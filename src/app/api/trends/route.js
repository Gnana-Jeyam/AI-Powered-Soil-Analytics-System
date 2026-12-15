import { getPool } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { privateJson } from "@/lib/privateResponse.mjs";

export async function GET(request) {
  const user = await getCurrentUser(request);
  if (!user) return privateJson({ error: "Sign in required." }, { status: 401 });

  const url = new URL(request.url);
  const farmName = url.searchParams.get("farm")?.trim() || "";
  const fieldName = url.searchParams.get("field")?.trim() || "";
  if (!farmName || !fieldName) {
    return privateJson({ error: "Farm and field names are required." }, { status: 400 });
  }

  try {
    const result = await getPool().query(
      `SELECT record.created_at AS date,
              record.nitrogen, record.phosphorus, record.potassium,
              record.ph, record.moisture, record.temperature,
              record.organic_matter AS "organicMatter"
       FROM soil_records record
       JOIN farm_fields field ON field.id = record.farm_field_id
       WHERE field.owner_user_id = $1
         AND field.farm_name = $2
         AND field.field_name = $3
       ORDER BY record.created_at ASC`,
      [user.id, farmName, fieldName]
    );
    return privateJson({
      farmName,
      fieldName,
      insufficientHistory: result.rows.length < 2,
      records: result.rows,
    });
  } catch (error) {
    console.error("Unable to load soil trends:", error);
    return privateJson({ error: "Could not load field trends." }, { status: 503 });
  }
}
