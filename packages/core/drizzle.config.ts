import { config } from "dotenv";
import { defineConfig } from "drizzle-kit";

// O .env fica na raiz do monorepo (o mesmo do app e do sincronizador).
config({ path: "../../.env", quiet: true });

export default defineConfig({
  dialect: "mysql",
  schema: "./db/schema.ts",
  out: "./drizzle",
  dbCredentials: { url: process.env.DATABASE_URL! },
});
