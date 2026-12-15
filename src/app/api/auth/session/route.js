import { connection } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { privateJson } from "@/lib/privateResponse.mjs";

export async function GET(request) {
  await connection();

  try {
    const user = await getCurrentUser(request);

    if (!user) {
      return privateJson({ error: "Sign in required." }, { status: 401 });
    }

    return privateJson({ user });
  } catch (error) {
    console.error("Unable to verify session:", error);
    return privateJson(
      { error: "Unable to verify your session." },
      { status: 503 }
    );
  }
}
