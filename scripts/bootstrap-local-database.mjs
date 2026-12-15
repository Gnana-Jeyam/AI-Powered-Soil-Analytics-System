import { randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import { access, rm, writeFile } from "node:fs/promises";
import pg from "pg";

const { Client, Pool } = pg;
const adminUser = process.env.SOIL_POSTGRES_ADMIN_USER || "postgres";
const adminPassword = process.env.SOIL_POSTGRES_ADMIN_PASSWORD;
const host = "127.0.0.1";
const port = 5432;
const database = "soil_analysis";
const username = "soil_app";
const envPath = ".env";

if (!adminPassword) {
  throw new Error(
    "Enter the local PostgreSQL administrator password when prompted."
  );
}

try {
  await access(envPath);
  throw new Error(
    "A .env file already exists. It was not changed; verify DATABASE_URL and run npm run db:migrate."
  );
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}

const admin = new Client({
  host,
  port,
  database: "postgres",
  user: adminUser,
  password: adminPassword,
  connectionTimeoutMillis: 5_000,
});
const appPassword = randomBytes(32).toString("base64url");
let createdRole = false;
let createdDatabase = false;
let envWritten = false;

try {
  await admin.connect();

  const { rows } = await admin.query(
    `SELECT
       EXISTS (SELECT 1 FROM pg_roles WHERE rolname = $1) AS role_exists,
       EXISTS (SELECT 1 FROM pg_database WHERE datname = $2) AS database_exists`,
    [username, database]
  );

  if (rows[0].role_exists || rows[0].database_exists) {
    throw new Error(
      'The "soil_app" role or "soil_analysis" database already exists. Nothing was changed; keep your existing credentials and run npm run db:migrate.'
    );
  }

  const { rows: literalRows } = await admin.query(
    "SELECT quote_literal($1) AS password",
    [appPassword]
  );

  await admin.query(
    `CREATE ROLE ${username} LOGIN PASSWORD ${literalRows[0].password}`
  );
  createdRole = true;

  await admin.query(`CREATE DATABASE ${database} OWNER ${username}`);
  createdDatabase = true;

  const connectionUrl = new URL("postgresql://localhost");
  connectionUrl.username = username;
  connectionUrl.password = appPassword;
  connectionUrl.hostname = host;
  connectionUrl.port = String(port);
  connectionUrl.pathname = `/${database}`;

  await writeFile(
    envPath,
    `DATABASE_URL=${connectionUrl.toString()}\n`,
    { flag: "wx", mode: 0o600 }
  );
  envWritten = true;

  const migration = spawnSync(
    process.execPath,
    ["--env-file=.env", "scripts/migrate.mjs"],
    { encoding: "utf8", stdio: "inherit" }
  );

  if (migration.error) throw migration.error;
  if (migration.status !== 0) {
    throw new Error(
      `The database was created, but its migration exited with status ${migration.status}.`
    );
  }

  console.log(
    "Local PostgreSQL is configured, the migration is applied, and .env has been created."
  );
  console.log("Restart the Next.js server and retry saving the report.");
} catch (error) {
  if (envWritten) {
    await rm(envPath, { force: true });
  }

  if (admin.connection.readyForQuery && (createdDatabase || createdRole)) {
    if (createdDatabase) {
      await admin.query(`DROP DATABASE IF EXISTS ${database}`);
    }
    if (createdRole) {
      await admin.query(`DROP ROLE IF EXISTS ${username}`);
    }
  }

  if (error.code === "28P01" || error.code === "28000") {
    throw new Error(
      'PostgreSQL rejected the password. Re-run npm run db:setup and enter the correct local "postgres" administrator password.'
    );
  }

  if (error.code === "ECONNREFUSED") {
    throw new Error(
      "Local PostgreSQL is not reachable on port 5432. Start the PostgreSQL Windows service and retry."
    );
  }

  throw error;
} finally {
  await admin.end().catch(() => {});
}
