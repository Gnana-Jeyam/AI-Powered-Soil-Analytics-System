import { promisify } from "node:util";
import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";

const scrypt = promisify(scryptCallback);
const keyLength = 64;

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, keyLength);

  return `scrypt$${salt.toString("base64url")}$${key.toString("base64url")}`;
}

export async function verifyPassword(password, encodedHash) {
  const [algorithm, encodedSalt, encodedKey] = encodedHash.split("$");

  if (algorithm !== "scrypt" || !encodedSalt || !encodedKey) return false;

  const salt = Buffer.from(encodedSalt, "base64url");
  const expectedKey = Buffer.from(encodedKey, "base64url");

  if (salt.length !== 16 || expectedKey.length !== keyLength) return false;

  const actualKey = await scrypt(password, salt, keyLength);

  return timingSafeEqual(expectedKey, actualKey);
}
