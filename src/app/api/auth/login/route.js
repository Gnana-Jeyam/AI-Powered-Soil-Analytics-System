import { getPool } from "@/lib/db";
import { verifyPassword } from "@/lib/passwords.mjs";
import { privateJson } from "@/lib/privateResponse.mjs";
import { createSession } from "@/lib/session";

export async function POST(request) {
  let payload;

  try {
    payload = await request.json();
  } catch {
    return privateJson({ error: "Invalid sign-in details." }, { status: 400 });
  }

  payload = payload && typeof payload === "object" ? payload : {};
  const email =
    typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
  const password = typeof payload.password === "string" ? payload.password : "";

  if (
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    password.length === 0 ||
    password.length > 128
  ) {
    return privateJson(
      { error: "Enter a valid email address and password." },
      { status: 400 }
    );
  }

  try {
    const result = await getPool().query(
      `SELECT id, name, email, password_hash
       FROM app_users
       WHERE email = $1`,
      [email]
    );
    const user = result.rows[0];

    if (!user || !(await verifyPassword(password, user.password_hash))) {
      return privateJson(
        { error: "Email or password is incorrect." },
        { status: 401 }
      );
    }

    await createSession(user.id);

    return privateJson({
      user: { id: user.id, name: user.name, email: user.email },
    });
  } catch (error) {
    console.error("Unable to sign in:", error);
    return privateJson(
      { error: "Sign in is unavailable. Please try again later." },
      { status: 503 }
    );
  }
}
