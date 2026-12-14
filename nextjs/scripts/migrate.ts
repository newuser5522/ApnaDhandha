import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import postgres from "postgres";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL is required. Set it before running npm run db:migrate.");
}

const migrationName = "0001_initial";
const migrationPath = resolve(process.cwd(), "drizzle/0001_initial.sql");
const migrationSql = await readFile(migrationPath, "utf8");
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
      console.log(`Migration ${migrationName} is already applied.`);
      return;
    }

    console.log(`Applying ${migrationName}...`);
    // Migration files contain trusted, version-controlled SQL. Execute the whole
    // file in the surrounding transaction so partial schema creation is rolled back.
    await tx.unsafe(migrationSql, [], { simple: true });
    const { createHash } = await import("node:crypto");
    const checksum = createHash("sha256").update(migrationSql).digest("hex");
    await tx`
      INSERT INTO apna_schema_migrations (name, checksum)
      VALUES (${migrationName}, ${checksum})
    `;
  });

  console.log("Database migration check completed.");
} finally {
  await client.end({ timeout: 5 });
}
