import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import * as schema from "./schema";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL is required. Configure a PostgreSQL database before starting ApnaDhandha.");
}

type DatabaseClient = ReturnType<typeof postgres>;
const globalForDatabase = globalThis as typeof globalThis & {
  apnaSql?: DatabaseClient;
};

const client =
  globalForDatabase.apnaSql ??
  postgres(connectionString, {
    max: 1,
    idle_timeout: 20,
    connect_timeout: 10,
    prepare: false,
  });

if (process.env.NODE_ENV !== "production") {
  globalForDatabase.apnaSql = client;
}

export const db = drizzle(client, { schema });
