import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { createHash } from "node:crypto";
import postgres from "postgres";

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is required. Set it before running npm run db:migrate.");
  }

  const migrationName = "0001_initial";
  const migrationPath = resolve(process.cwd(), "drizzle/0001_initial.sql");
  const migrationSql = await readFile(migrationPath, "utf8");
  const checksum = createHash("sha256").update(migrationSql).digest("hex");
  const client = postgres(connectionString, {
    max: 1,
    connect_timeout: 15,
    idle_timeout: 5,
    prepare: false,
  });

  try {
    await client.unsafe(`
      CREATE TABLE IF NOT EXISTS apna_schema_migrations (
        name varchar(120) PRIMARY KEY,
        checksum char(64) NOT NULL,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `);

    await client.begin(async (tx) => {
      await tx`SELECT pg_advisory_xact_lock(hashtext('apnadhandha:schema-migrations'))`;
      const [existing] = await tx`
        SELECT name, checksum
        FROM apna_schema_migrations
        WHERE name = ${migrationName}
        LIMIT 1
      `;

      if (existing) {
        if (String(existing.checksum).trim() !== checksum) {
          throw new Error(`Applied migration ${migrationName} does not match the version-controlled SQL. Do not edit an applied migration; create a new migration instead.`);
        }
        console.log(`Migration ${migrationName} is already applied.`);
        return;
      }

      console.log(`Applying ${migrationName}...`);
      // Migration files contain trusted, version-controlled SQL. Execute the whole
      // file in the surrounding transaction so partial schema creation is rolled back.
      await tx.unsafe(migrationSql);
      await tx`
        INSERT INTO apna_schema_migrations (name, checksum)
        VALUES (${migrationName}, ${checksum})
      `;
    });

    console.log("Database migration check completed.");
  } finally {
    await client.end({ timeout: 5 });
  }
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
