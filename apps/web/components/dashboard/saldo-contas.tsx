import { CircleAlert, RefreshCcwDot } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { haQuanto, resumoContas } from "@financas/core/contas";
import { listarContas, SemCredenciaisDespezzas } from "@financas/core/despezzas";
import { formatarBRL } from "@financas/core/format";
import { Indicador } from "@/components/dashboard/indicador";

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
    <Indicador
      destaque
      titulo={TITULO}
      href="/contas"
      valor={r ? formatarBRL(r.resumo.total) : "—"}
      tom={r && r.resumo.total < 0 ? "negativo" : "normal"}
      detalhe={
        semCredenciais ? (
          "Cadastre as credenciais do Despezzas em Configurações"
        ) : !r ? (
          "Não foi possível consultar o Despezzas"
        ) : r.resumo.comAtencao > 0 ? (
          <span className="flex items-center gap-1 text-destructive">
            <CircleAlert className="size-3" />
            {r.resumo.comAtencao === 1
              ? "1 conta precisa de atenção"
              : `${r.resumo.comAtencao} contas precisam de atenção`}
          </span>
        ) : (
          `${r.resumo.contasNoTotal} ${r.resumo.contasNoTotal === 1 ? "conta" : "contas"}`
        )
      }
    />
  );
}

/**
 * Aviso discreto, no cabeçalho, de quando os bancos foram sincronizados no
 * Despezzas pela última vez (vale para a página toda). Some se não houver dado.
 */
export async function SincronizacaoBancos({ userId }: { userId: string }) {
  const r = await consultar(userId);
  if (!r || r === "sem_credenciais" || !r.resumo.maisAntiga) return null;
  const quando = haQuanto(r.resumo.maisAntiga, r.agora);
  return (
    <span
      className="hidden items-center gap-1.5 text-xs text-muted-foreground md:flex"
      title="Última sincronização dos bancos no Despezzas (a conta mais desatualizada)"
    >
      <RefreshCcwDot className="size-3.5" aria-hidden />
      Bancos sincronizados {quando}
    </span>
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
