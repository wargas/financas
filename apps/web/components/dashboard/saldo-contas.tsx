import Link from "next/link";
import { CircleAlert } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { haQuanto, resumoContas } from "@financas/core/contas";
import { listarContas, SemCredenciaisDespezzas } from "@financas/core/despezzas";
import { formatarBRL } from "@financas/core/format";
import { cn } from "@/lib/utils";

const TITULO = "Saldo nas contas";

/**
 * Consulta o Despezzas; null se ele não responder (o dashboard segue sem o saldo)
 * e "sem_credenciais" se o usuário ainda não cadastrou as credenciais.
 */
async function consultar(userId: string) {
  try {
    return { resumo: resumoContas(await listarContas(userId)), agora: Date.now() };
  } catch (e) {
    if (e instanceof SemCredenciaisDespezzas) return "sem_credenciais" as const;
    console.error(e);
    return null;
  }
}

/** Indicador do dashboard com o saldo total das contas do Despezzas. */
export async function SaldoContas({ userId }: { userId: string }) {
  const consulta = await consultar(userId);
  const semCredenciais = consulta === "sem_credenciais";
  const r = semCredenciais ? null : consulta;
  return (
    <Card size="sm" className="relative">
      <CardHeader>
        <CardDescription>
          {/* O cartão inteiro leva à página de contas. */}
          <Link href="/contas" className="after:absolute after:inset-0">
            {TITULO}
          </Link>
        </CardDescription>
        <CardTitle className={cn("text-2xl tabular-nums", r && r.resumo.total < 0 && "text-destructive")}>
          {r ? formatarBRL(r.resumo.total) : "—"}
        </CardTitle>
      </CardHeader>
      <CardContent className="text-xs text-muted-foreground">
        {semCredenciais ? (
          "Cadastre as credenciais do Despezzas em Configurações"
        ) : !r ? (
          "Não foi possível consultar o Despezzas"
        ) : r.resumo.comAtencao > 0 ? (
          <span className="flex items-center gap-1 text-destructive">
            <CircleAlert className="size-3" />
            {r.resumo.comAtencao === 1 ? "1 conta precisa de atenção" : `${r.resumo.comAtencao} contas precisam de atenção`}
          </span>
        ) : (
          `${r.resumo.contasNoTotal} ${r.resumo.contasNoTotal === 1 ? "conta" : "contas"}${
            r.resumo.maisAntiga ? ` · sincronizado ${haQuanto(r.resumo.maisAntiga, r.agora)}` : ""
          }`
        )}
      </CardContent>
    </Card>
  );
}

export function SaldoContasCarregando() {
  return (
    <Card size="sm">
      <CardHeader>
        <CardDescription>{TITULO}</CardDescription>
        <Skeleton className="h-8 w-36" />
      </CardHeader>
      <CardContent>
        <Skeleton className="h-4 w-44" />
      </CardContent>
    </Card>
  );
}
