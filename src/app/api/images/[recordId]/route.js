import { getPool } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { privateJson } from "@/lib/privateResponse.mjs";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(request, { params }) {
  const { recordId } = await params;

  if (!uuidPattern.test(recordId)) {
    return privateJson({ error: "Invalid soil report ID." }, { status: 400 });
  }

  const variant = new URL(request.url).searchParams.get("variant");

  if (variant && !["original", "processed", "mask"].includes(variant)) {
    return privateJson(
      { error: "Image variant must be original, processed, or mask." },
      { status: 400 }
    );
  }

  try {
    const user = await getCurrentUser(request);

    if (!user) {
      return privateJson({ error: "Sign in required." }, { status: 401 });
    }

    const imageColumn =
      variant === "original"
        ? "original_image"
        : variant === "mask"
        ? "segmentation_mask"
        : "processed_image";
    const formatColumn =
      variant === "original"
        ? "original_format"
        : variant === "mask"
        ? "'png'"
        : "'jpeg'";
    const result = await getPool().query(
      `SELECT ${imageColumn} AS image, ${formatColumn} AS format
       FROM soil_record_images AS image
       JOIN soil_records AS record ON record.id = image.soil_record_id
       JOIN farm_fields AS field ON field.id = record.farm_field_id
       WHERE image.soil_record_id = $1
         AND field.owner_user_id = $2`,
      [recordId, user.id]
    );

    if (!result.rows[0] || !result.rows[0].image) {
      return privateJson({ error: "Soil image not found." }, { status: 404 });
    }

    return new Response(result.rows[0].image, {
      headers: {
        "Content-Type": `image/${result.rows[0].format}`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error("Unable to load soil image:", error);
    return privateJson(
      { error: "Could not load the soil image." },
      { status: 503 }
    );
  }
}
