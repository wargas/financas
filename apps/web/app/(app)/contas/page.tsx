import { Suspense } from "react";
import { CircleAlert } from "lucide-react";
import { SincronizarEspelho } from "@/components/espelho/sincronizar-espelho";
import { TabelaContas } from "@/components/contas/tabela-contas";
import { EsqueletoPagina } from "@/components/esqueleto-pagina";
import { PageHeader } from "@/components/page-header";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  listarContas,
  mensagemErroDespezzas,
  SemCredenciaisDespezzas,
  type ContaDespezzas,
} from "@financas/core/despezzas";
import { AvisoSemCredenciais } from "@/components/aviso-sem-credenciais";
import { haQuanto, resumoContas } from "@financas/core/contas";
import { formatarBRL } from "@financas/core/format";
import { estadoEspelho } from "@financas/core/espelho/leitura";
import { requireUser } from "@/lib/session";
import { cn } from "@/lib/utils";

const TITULO = "Contas do Despezzas";
const dataHora = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Sao_Paulo",
});

export default function ContasPage() {
  return (
    <Suspense
      fallback={
        <>
          <PageHeader titulo={TITULO} />
          <EsqueletoPagina
            cards={4}
            linhas={6}
            rotulo="Consultando as contas"
          />
        </>
      }
    >
      <Conteudo />
    </Suspense>
  );
}

/** Contas do Despezzas e o instante da consulta (base do "há quanto tempo"). */
async function consultar(userId: string) {
  try {
    return {
      contas: await listarContas(userId),
      erro: null,
      agora: Date.now(),
    };
  } catch (e) {
    if (e instanceof SemCredenciaisDespezzas)
      return {
        contas: null,
        erro: null,
        semCredenciais: true,
        agora: Date.now(),
      };
    console.error(e);
    return { contas: null, erro: mensagemErroDespezzas(e), agora: Date.now() };
  }
}

async function Conteudo() {
  const user = await requireUser();
  const [r, espelho] = await Promise.all([
    consultar(user.id),
    estadoEspelho(user.id),
  ]);
  const { contas, erro, agora } = r;
  const semCredenciais = "semCredenciais" in r;

  return (
    <>
      <PageHeader atualizar titulo={TITULO}>
        {!semCredenciais && <SincronizarEspelho estado={espelho} />}
      </PageHeader>
      <main className="flex flex-1 flex-col gap-4 p-4 md:p-6">
        {semCredenciais ? (
          <AvisoSemCredenciais />
        ) : erro || !contas ? (
          <Card>
            <CardHeader>
              <CardTitle>Não foi possível consultar o Despezzas</CardTitle>
              <CardDescription>{erro}</CardDescription>
            </CardHeader>
          </Card>
        ) : contas.length === 0 ? (
          <p className="text-muted-foreground">
            Nenhuma conta cadastrada no Despezzas.
          </p>
        ) : (
          <>
            <Resumo contas={contas} agora={agora} />
            <TabelaContas contas={contas} agora={agora} />
          </>
        )}
      </main>
    </>
  );
}

function Resumo({
  contas,
  agora,
}: {
  contas: ContaDespezzas[];
  agora: number;
}) {
  const { total, contasNoTotal, maisAntiga, comAtencao } = resumoContas(contas);

  return (
    <Card>
      <CardHeader>
        <CardDescription>Saldo total</CardDescription>
        <CardTitle
          className={cn(
            "text-3xl tabular-nums",
            total < 0 && "text-destructive",
          )}
        >
          {formatarBRL(total)}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-x-6 gap-y-1 text-sm text-muted-foreground">
        <span>
          {contasNoTotal} de {contas.length} contas no total
        </span>
        {maisAntiga && (
          <span title={dataHora.format(new Date(maisAntiga))}>
            Sincronização mais antiga: {haQuanto(maisAntiga, agora)}
          </span>
        )}
        {comAtencao > 0 && (
          <span className="flex items-center gap-1 text-destructive">
            <CircleAlert className="size-4" />
            {comAtencao === 1
              ? "1 conta precisa de atenção"
              : `${comAtencao} contas precisam de atenção`}
          </span>
        )}
      </CardContent>
    </Card>
  );
}
