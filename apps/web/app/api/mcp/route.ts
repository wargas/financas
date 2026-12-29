import { requireMcpAuth } from "@better-auth/mcp";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { auth, ESCOPO_MCP, RECURSO_MCP } from "@/lib/auth";
import { criarServidor } from "@/lib/mcp/servidor";

/**
 * Servidor MCP (só leitura) das finanças. Sem token válido responde 401 com o
 * endereço dos metadados do OAuth, e o cliente (ex.: o Claude) inicia o login.
 */
const mcp = createMcpHandler(({ authInfo }) => {
  const userId = authInfo?.extra?.userId;
  if (typeof userId !== "string") throw new Error("Token sem usuário");
  return criarServidor(userId);
});

const atender = requireMcpAuth(
  auth,
  (req, claims) => {
    if (typeof claims.sub !== "string")
      return new Response(null, { status: 401 });
    return mcp.fetch(req, {
      authInfo: {
        token: "",
        clientId: typeof claims.azp === "string" ? claims.azp : "",
        scopes: typeof claims.scope === "string" ? claims.scope.split(" ") : [],
        expiresAt: claims.exp,
        extra: { userId: claims.sub },
      },
    });
  },
  { resource: RECURSO_MCP, requiredScopes: [ESCOPO_MCP] },
);

export const GET = atender;
export const POST = atender;
export const DELETE = atender;
