import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { bearer, jwt } from "better-auth/plugins";
import { cimd } from "@better-auth/cimd";
import { fetchClientMetadataResource } from "@better-auth/cimd/node";
import { mcp } from "@better-auth/mcp";
import { db } from "@financas/core/db";
import * as schema from "@financas/core/db/schema";

/** Endereço do servidor MCP: os tokens do OAuth valem só para ele. */
export const RECURSO_MCP = new URL(
  "/api/mcp",
  process.env.BETTER_AUTH_URL ?? "http://localhost:3000",
).href;

/** Escopo que dá acesso (leitura) às finanças pelo MCP. */
export const ESCOPO_MCP = "financas:ler";
/** Escopo extra das ferramentas que gravam (criar, alterar e excluir lançamentos, metas e movimentações do caixa). */
export const ESCOPO_MCP_ESCRITA = "financas:escrever";

export const auth = betterAuth({
  database: drizzleAdapter(db, { provider: "mysql", schema }),
  emailAndPassword: { enabled: true },
  // /token do plugin jwt emitiria JWT de sessão com a mesma chave dos tokens do MCP.
  disabledPaths: ["/token"],
  plugins: [
    // bearer: o app iOS recebe o token no header `set-auth-token` do login e o envia
    // em `Authorization: Bearer <token>`.
    bearer(),
    // Assina os tokens de acesso do OAuth (o MCP confere pela chave pública).
    jwt({ disableSettingJwtHeader: true }),
    // Servidor OAuth para o MCP: o Claude abre /login e /consentimento, e o
    // token sai preso ao endereço do MCP.
    mcp({
      loginPage: "/login",
      consentPage: "/consentimento",
      resource: RECURSO_MCP,
      scopes: [
        "openid",
        "profile",
        "email",
        "offline_access",
        ESCOPO_MCP,
        ESCOPO_MCP_ESCRITA,
      ],
      // Clientes se identificam por documento de metadados (CIMD) ou, nos que
      // ainda não usam, por registro dinâmico; nos dois casos o usuário entra e
      // autoriza antes de qualquer token.
      allowDynamicClientRegistration: true,
      allowUnauthenticatedClientRegistration: true,
      clientRegistrationDefaultApplicationType: "infer",
    }),
    cimd({ fetchClientMetadataResource, metadataProfile: "mcp-2026-07-28" }),
    // nextCookies deve ser o último plugin.
    nextCookies(),
  ],
});
