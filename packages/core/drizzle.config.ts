import { config } from "dotenv";
import { defineConfig } from "drizzle-kit";
import { opcoesTls } from "./db/tls";

// O .env fica na raiz do monorepo (o mesmo do app e do sincronizador).
config({ path: "../../.env", quiet: true });

export default defineConfig({
  dialect: "mysql",
  schema: "./db/schema.ts",
  out: "./drizzle",
  dbCredentials: credenciais(process.env.DATABASE_URL!),
});

/** O drizzle-kit só aceita TLS com as credenciais separadas (não pela URL). */
function credenciais(url: string) {
  const u = new URL(url);
  return {
    host: u.hostname,
    port: Number(u.port) || 3306,
    user: decodeURIComponent(u.username),
    password: decodeURIComponent(u.password),
    database: u.pathname.slice(1),
    ssl: opcoesTls(),
  };
}
