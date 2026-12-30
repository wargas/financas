import "server-only";
import { drizzle } from "drizzle-orm/mysql2";
import mysql from "mysql2/promise";
import * as schema from "./schema";
import { opcoesTls } from "./tls";

// Reaproveita o pool entre reloads do dev server.
const globalForDb = globalThis as unknown as { pool?: mysql.Pool };

const pool =
  globalForDb.pool ??
  mysql.createPool({
    uri: process.env.DATABASE_URL!,
    ssl: opcoesTls(),
    connectionLimit: 10,
    // Colunas DATE voltam como "YYYY-MM-DD" (o drizzle não converte no modo string
    // e um Date em JS aplicaria fuso horário). TIMESTAMP continua como Date.
    dateStrings: ["DATE"],
  });

if (process.env.NODE_ENV !== "production") globalForDb.pool = pool;

export const db = drizzle({ client: pool, schema, mode: "default" });
