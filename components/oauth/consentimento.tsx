"use client";

import { useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { authClient } from "@/lib/auth-client";

/** O que cada escopo deixa o app fazer, em palavras do dia a dia. */
const DESCRICAO_ESCOPO: Record<string, string> = {
  "financas:ler":
    "Ver suas finanças: lançamentos, metas, planejamento, fluxo de caixa, faturas, parcelas, empréstimos e assinaturas.",
  "financas:escrever":
    "Criar e alterar lançamentos, metas e movimentações do caixa (marcar como pago, trocar categoria, tags…). Também pode excluir lançamentos, metas e movimentações do caixa.",
  openid: "Saber qual é a sua conta",
  profile: "Ver seu nome",
  email: "Ver seu e-mail",
  offline_access: "Continuar conectado sem pedir login de novo",
};

export function Consentimento({
  app,
  escopos,
  usuario,
}: {
  app: { nome: string; site: string | null };
  escopos: string[];
  usuario: string;
}) {
  const [enviando, setEnviando] = useState<"aceitar" | "recusar" | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  async function responder(accept: boolean) {
    setErro(null);
    setEnviando(accept ? "aceitar" : "recusar");
    // O plugin do cliente junta a consulta assinada da URL; a resposta traz o
    // endereço de volta para o app, e o cliente redireciona sozinho.
    const { error } = await authClient.$fetch("/oauth2/consent", {
      method: "POST",
      body: { accept },
    });
    if (error) {
      setEnviando(null);
      setErro(error.message ?? "Não foi possível concluir. Tente de novo.");
    }
  }

  return (
    <Card className="w-full max-w-md">
      <CardHeader>
        <CardTitle>Autorizar {app.nome}?</CardTitle>
        <CardDescription>
          {app.site ? (
            <>
              <span className="break-all">{app.site}</span> quer acessar a
              conta{" "}
            </>
          ) : (
            "Este aplicativo quer acessar a conta "
          )}
          <span className="font-medium text-foreground">{usuario}</span>.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 text-sm">
        <p className="text-muted-foreground">Ele poderá:</p>
        <ul className="flex flex-col gap-2">
          {escopos.map((e) => (
            <li key={e} className="flex gap-2">
              <Check className="mt-0.5 size-4 shrink-0 text-emerald-600" />
              <span>{DESCRICAO_ESCOPO[e] ?? e}</span>
            </li>
          ))}
        </ul>
        <p className="text-xs text-muted-foreground">
          Autorize só se foi você que pediu para conectar. Para cortar o acesso
          depois, remova o conector no aplicativo.
        </p>
        {erro && <p className="text-destructive">{erro}</p>}
      </CardContent>
      <CardFooter className="flex justify-end gap-2">
        <Button
          variant="outline"
          disabled={enviando !== null}
          onClick={() => responder(false)}
        >
          {enviando === "recusar" && <Loader2 className="animate-spin" />}
          Recusar
        </Button>
        <Button disabled={enviando !== null} onClick={() => responder(true)}>
          {enviando === "aceitar" && <Loader2 className="animate-spin" />}
          Autorizar
        </Button>
      </CardFooter>
    </Card>
  );
}
