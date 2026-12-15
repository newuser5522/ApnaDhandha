import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import * as schema from "./schema";

type DatabaseInstance = ReturnType<typeof createDatabase>;
let cachedDatabase: DatabaseInstance | undefined;

function createDatabase() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is required. Configure PostgreSQL before using ApnaDhandha APIs.");
  }

  const globalForDatabase = globalThis as typeof globalThis & {
    apnaSql?: ReturnType<typeof postgres>;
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

  return drizzle(client, { schema });
}

function getDatabase(): DatabaseInstance {
  cachedDatabase ??= createDatabase();
  return cachedDatabase;
}

// Defer DATABASE_URL validation until a data operation runs. This allows Next.js
// build workers to compile routes without requiring production secrets at build time.
export const db = new Proxy({} as DatabaseInstance, {
  get(_target, property) {
    const database = getDatabase();
    const value = Reflect.get(database, property, database);
    return typeof value === "function" ? value.bind(database) : value;
  },
});
