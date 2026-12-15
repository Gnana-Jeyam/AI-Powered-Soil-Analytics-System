import { getPool } from "@/lib/db";
import { hashPassword } from "@/lib/passwords.mjs";
import { privateJson } from "@/lib/privateResponse.mjs";
import { createSession } from "@/lib/session";

export async function POST(request) {
  let payload;

  try {
    payload = await request.json();
  } catch {
    return privateJson({ error: "Invalid registration details." }, { status: 400 });
  }

  payload = payload && typeof payload === "object" ? payload : {};
  const name = typeof payload.name === "string" ? payload.name.trim() : "";
  const email =
    typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
  const password = typeof payload.password === "string" ? payload.password : "";

  if (
    name.length < 2 ||
    name.length > 80 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    email.length > 254 ||
    password.length < 8 ||
    password.length > 128
  ) {
    return privateJson(
      { error: "Enter a name, valid email, and password with 8–128 characters." },
      { status: 400 }
    );
  }

  try {
    const passwordHash = await hashPassword(password);
    const result = await getPool().query(
      `INSERT INTO app_users (name, email, password_hash)
       VALUES ($1, $2, $3)
       RETURNING id, name, email`,
      [name, email, passwordHash]
    );

    await createSession(result.rows[0].id);

    return privateJson({ user: result.rows[0] }, { status: 201 });
  } catch (error) {
    if (error.code === "23505") {
      return privateJson(
        { error: "An account with this email already exists. Please sign in." },
        { status: 409 }
      );
    }

    console.error("Unable to register account:", error);
    return privateJson(
      { error: "Account registration is unavailable. Please try again later." },
      { status: 503 }
    );
  }
}
