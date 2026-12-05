import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { bearer } from "better-auth/plugins";
import { db } from "@/lib/db";
import * as schema from "@/lib/db/schema";

export const auth = betterAuth({
  database: drizzleAdapter(db, { provider: "mysql", schema }),
  emailAndPassword: { enabled: true },
  // bearer: o app iOS recebe o token no header `set-auth-token` do login e o envia
  // em `Authorization: Bearer <token>`. nextCookies deve ser o último plugin.
  plugins: [bearer(), nextCookies()],
});
