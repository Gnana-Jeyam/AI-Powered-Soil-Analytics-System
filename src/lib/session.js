import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { getPool } from "@/lib/db";

const cookieName = "soil_session";
const sessionLifetimeSeconds = 60 * 60 * 24 * 30;

function hashToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

function getTokenFromRequest(request) {
  const cookie = request.headers
    .get("cookie")
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${cookieName}=`));

  return cookie?.slice(cookieName.length + 1) || null;
}

export async function createSession(userId) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + sessionLifetimeSeconds * 1000);

  await getPool().query(
    `INSERT INTO app_sessions (token_hash, user_id, expires_at)
     VALUES ($1, $2, $3)`,
    [hashToken(token), userId, expiresAt]
  );

  const cookieStore = await cookies();
  cookieStore.set(cookieName, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: sessionLifetimeSeconds,
  });
}

export async function getCurrentUser(request) {
  const token = getTokenFromRequest(request);

  if (!token) return null;

  const result = await getPool().query(
    `SELECT app_users.id, app_users.name, app_users.email
     FROM app_sessions
     JOIN app_users ON app_users.id = app_sessions.user_id
     WHERE app_sessions.token_hash = $1
       AND app_sessions.expires_at > now()`,
    [hashToken(token)]
  );

  return result.rows[0] || null;
}

export async function deleteCurrentSession(request) {
  const cookieStore = await cookies();
  const token = getTokenFromRequest(request);

  if (token) {
    await getPool().query("DELETE FROM app_sessions WHERE token_hash = $1", [
      hashToken(token),
    ]);
  }

  cookieStore.delete(cookieName);
}
