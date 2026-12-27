import { Suspense } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Consentimento } from "@/components/oauth/consentimento";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { auth } from "@/lib/auth";

/**
 * Tela em que o usuário autoriza um app OAuth (ex.: o conector MCP do Claude) a
 * ler as finanças dele. O servidor OAuth manda para cá, com a consulta assinada
 * na URL, quando o app ainda não tem a autorização.
 */
export default function ConsentimentoPage({
  searchParams,
}: PageProps<"/consentimento">) {
  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <Suspense fallback={<p className="text-muted-foreground">Carregando…</p>}>
        <Conteudo searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

const texto = (v: string | string[] | undefined) =>
  typeof v === "string" ? v : "";

async function Conteudo({
  searchParams,
}: Pick<PageProps<"/consentimento">, "searchParams">) {
  const sp = await searchParams;
  const h = await headers();
  const session = await auth.api.getSession({ headers: h });
  if (!session) redirect("/login");

  const clientId = texto(sp.client_id);
  const cliente = clientId
    ? await auth.api
        .getOAuthClientPublic({ query: { client_id: clientId }, headers: h })
        .catch(() => null)
    : null;
  if (!cliente)
    return (
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>Pedido inválido</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          Não encontramos o aplicativo que pediu acesso. Volte para ele e tente
          conectar de novo.
        </CardContent>
      </Card>
    );

  return (
    <Consentimento
      app={{
        nome: cliente.client_name ?? cliente.client_id,
        site: cliente.client_uri ?? null,
      }}
      escopos={texto(sp.scope).split(" ").filter(Boolean)}
      usuario={session.user.email}
    />
  );
}
