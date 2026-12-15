import { privateJson } from "@/lib/privateResponse.mjs";
import { deleteCurrentSession } from "@/lib/session";

export async function POST(request) {
  try {
    await deleteCurrentSession(request);
    return privateJson({ success: true });
  } catch (error) {
    console.error("Unable to sign out:", error);
    return privateJson({ error: "Unable to sign out." }, { status: 503 });
  }
}
