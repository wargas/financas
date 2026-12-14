import { Suspense } from "react";
import { CircleAlert, Clock } from "lucide-react";
import { BotaoAtualizar } from "@/components/contas/botao-atualizar";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { listarContas, mensagemErroDespezzas, type ContaDespezzas } from "@/lib/despezzas";
import { formatarBRL } from "@/lib/format";
import { requireUser } from "@/lib/session";
import { cn } from "@/lib/utils";

const TITULO = "Contas do Despezzas";
/** Sem sincronizar há mais que isso, a conta é marcada como desatualizada. */
const HORAS_DESATUALIZADA = 24;

const SUBTIPOS: Record<string, string> = {
  CHECKING_ACCOUNT: "Conta corrente",
  SAVINGS_ACCOUNT: "Poupança",
};

const dataHora = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Sao_Paulo",
});
const relativo = new Intl.RelativeTimeFormat("pt-BR", { numeric: "auto" });

function haQuanto(iso: string, agora: number) {
  const min = Math.round((agora - new Date(iso).getTime()) / 60_000);
  if (min < 1) return "agora";
  if (min < 60) return relativo.format(-min, "minute");
  const h = Math.round(min / 60);
  if (h < 24) return relativo.format(-h, "hour");
  return relativo.format(-Math.round(h / 24), "day");
}

export default function ContasPage() {
  return (
    <Suspense
      fallback={
        <>
          <PageHeader titulo={TITULO} />
          <p className="p-6 text-muted-foreground">Consultando o Despezzas…</p>
        </>
      }
    >
      <Conteudo />
    </Suspense>
  );
}

/** Contas do Despezzas e o instante da consulta (base do "há quanto tempo"). */
async function consultar() {
  try {
    return { contas: await listarContas(), erro: null, agora: Date.now() };
  } catch (e) {
    console.error(e);
    return { contas: null, erro: mensagemErroDespezzas(e), agora: Date.now() };
  }
}

async function Conteudo() {
  await requireUser();
  const { contas, erro, agora } = await consultar();

  return (
    <>
      <PageHeader titulo={TITULO}>
        <BotaoAtualizar />
      </PageHeader>
      <main className="flex flex-1 flex-col gap-4 p-4 md:p-6">
        {erro || !contas ? (
          <Card>
            <CardHeader>
              <CardTitle>Não foi possível consultar o Despezzas</CardTitle>
              <CardDescription>{erro}</CardDescription>
            </CardHeader>
          </Card>
        ) : contas.length === 0 ? (
          <p className="text-muted-foreground">Nenhuma conta cadastrada no Despezzas.</p>
        ) : (
          <>
            <Resumo contas={contas} agora={agora} />
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {contas.map((c) => (
                <CartaoConta key={c.id} conta={c} agora={agora} />
              ))}
            </div>
          </>
        )}
      </main>
    </>
  );
}

function Resumo({ contas, agora }: { contas: ContaDespezzas[]; agora: number }) {
  const noTotal = contas.filter((c) => c.noSaldoTotal);
  const total = noTotal.reduce((s, c) => s + c.saldo, 0);
  const datas = contas.flatMap((c) => (c.conectada && c.atualizadaEm ? [c.atualizadaEm] : [])).sort();
  const maisAntiga = datas[0];
  const comAtencao = contas.filter((c) => c.precisaAtencao).length;

  return (
    <Card>
      <CardHeader>
        <CardDescription>Saldo total</CardDescription>
        <CardTitle className={cn("text-3xl tabular-nums", total < 0 && "text-destructive")}>
          {formatarBRL(total)}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-x-6 gap-y-1 text-sm text-muted-foreground">
        <span>
          {noTotal.length} de {contas.length} contas no total
        </span>
        {maisAntiga && (
          <span title={dataHora.format(new Date(maisAntiga))}>
            Sincronização mais antiga: {haQuanto(maisAntiga, agora)}
          </span>
        )}
        {comAtencao > 0 && (
          <span className="flex items-center gap-1 text-destructive">
            <CircleAlert className="size-4" />
            {comAtencao === 1 ? "1 conta precisa de atenção" : `${comAtencao} contas precisam de atenção`}
          </span>
        )}
      </CardContent>
    </Card>
  );
}

function CartaoConta({ conta: c, agora }: { conta: ContaDespezzas; agora: number }) {
  const desatualizada =
    c.conectada && c.atualizadaEm && agora - new Date(c.atualizadaEm).getTime() > HORAS_DESATUALIZADA * 3_600_000;
  const detalhe = [c.banco, c.subtipo ? (SUBTIPOS[c.subtipo] ?? c.subtipo) : null, !c.conectada && "Manual"]
    .filter(Boolean)
    .join(" · ");

  return (
    <Card>
      <CardHeader className="flex flex-row items-center gap-3">
        {c.logo ? (
          // Logos de bancos vêm de CDNs externos; não vale configurar o next/image para isso.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={c.logo} alt="" className="size-9 shrink-0 rounded-md bg-muted object-contain p-1" />
        ) : (
          <div className="size-9 shrink-0 rounded-md bg-muted" />
        )}
        <div className="min-w-0 flex-1">
          <CardTitle className="truncate">{c.nome}</CardTitle>
          {detalhe && <CardDescription className="truncate">{detalhe}</CardDescription>}
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        <p className={cn("text-2xl font-semibold tabular-nums", c.saldo < 0 && "text-destructive")}>
          {formatarBRL(c.saldo)}
        </p>
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <span className="flex items-center gap-1">
            <Clock className="size-3.5" />
            {c.atualizadaEm ? (
              <span title={haQuanto(c.atualizadaEm, agora)}>
                {c.conectada ? "Sincronizada em" : "Editada em"} {dataHora.format(new Date(c.atualizadaEm))}{" "}
                <span className="text-xs">({haQuanto(c.atualizadaEm, agora)})</span>
              </span>
            ) : (
              "Sem data de atualização"
            )}
          </span>
        </div>
        {(c.precisaAtencao || desatualizada || !c.noSaldoTotal) && (
          <div className="flex flex-wrap gap-1.5">
            {c.precisaAtencao && (
              <Badge variant="destructive">
                <CircleAlert />
                Conexão precisa de atenção
              </Badge>
            )}
            {desatualizada && !c.precisaAtencao && <Badge variant="secondary">Desatualizada</Badge>}
            {!c.noSaldoTotal && <Badge variant="outline">Fora do saldo total</Badge>}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
