import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { PHASE_PRODUCTION_BUILD } from "next/constants";
import { hostedDatabaseCredentials } from "@/lib/hosted-database.mjs";
import * as schema from "./schema";

const hostedRuntime = process.env.VERCEL === "1" && process.env.NEXT_PHASE !== PHASE_PRODUCTION_BUILD;
const credentials = hostedRuntime ? hostedDatabaseCredentials() : {
  url: process.env.TURSO_DATABASE_URL ?? "file:local.db",
  authToken: process.env.TURSO_AUTH_TOKEN,
};
const client = createClient(credentials);

export const db = drizzle(client, { schema });
