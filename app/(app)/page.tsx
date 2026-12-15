import { Suspense } from "react";
import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { FluxoChart } from "@/components/dashboard/fluxo-chart";
import { PendentesList } from "@/components/dashboard/pendentes-list";
import {
  FaturasMes,
  FaturasMesCarregando,
} from "@/components/dashboard/faturas-mes";
import {
  SaldoContas,
  SaldoContasCarregando,
} from "@/components/dashboard/saldo-contas";
import { PageHeader } from "@/components/page-header";
import { CaixaChart } from "@/components/dashboard/caixa-chart";
import { PeriodoNav } from "@/components/periodo-nav";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  chaveMes,
  deslocarMes,
  formatarCompetencia,
  hojeISO,
  lerMes,
  nomeMes,
} from "@/lib/datas";
import { fluxoCaixaDoAno } from "@/lib/caixa/queries";
import {
  despesasPorCategoria,
  fluxoDoAno,
  pendentesAte,
  totaisDoMes,
} from "@/lib/dashboard/queries";
import { formatarBRL } from "@/lib/format";
import { requireUser } from "@/lib/session";

export default function DashboardPage({ searchParams }: PageProps<"/">) {
  return (
    <Suspense
      fallback={
        <>
          <PageHeader titulo="Dashboard" />
          <p className="p-6 text-muted-foreground">Carregando…</p>
        </>
      }
    >
      <Dashboard searchParams={searchParams} />
    </Suspense>
  );
}

function Indicador({
  titulo,
  valor,
  detalhe,
}: {
  titulo: string;
  valor: number;
  detalhe: string;
}) {
  return (
    <Card size="sm">
      <CardHeader>
        <CardDescription>{titulo}</CardDescription>
        <CardTitle className="text-2xl tabular-nums">
          {formatarBRL(valor)}
        </CardTitle>
      </CardHeader>
      <CardContent className="text-xs text-muted-foreground">
        {detalhe}
      </CardContent>
    </Card>
  );
}

async function Dashboard({
  searchParams,
}: Pick<PageProps<"/">, "searchParams">) {
  const user = await requireUser();
  const sp = await searchParams;
  const am = lerMes(sp.mes);
  // Ano do gráfico do caixa (independente do mês do dashboard).
  const anoCaixa =
    Number(sp.caixa) >= 2000 && Number(sp.caixa) <= 2100
      ? Number(sp.caixa)
      : am.ano;
  const urlCaixa = (ano: number) => `/?mes=${chaveMes(am)}&caixa=${ano}`;
  const [totais, fluxo, porCategoria, pendentes, caixa] = await Promise.all([
    totaisDoMes(user.id, am),
    fluxoDoAno(user.id, am.ano),
    despesasPorCategoria(user.id, am),
    pendentesAte(user.id, am),
    fluxoCaixaDoAno(user.id, anoCaixa, hojeISO().slice(0, 7)),
  ]);
  const caixaVazio = caixa.every((m) => !m.entradas && !m.saidas && !m.saldo);
  const { receita, despesa } = totais;
  const saldo = receita.lancado - despesa.lancado;
  const saldoPlanejado = receita.planejado - despesa.planejado;

  return (
    <>
      <PageHeader titulo="Dashboard">
        <PeriodoNav
          rotulo={nomeMes(am)}
          rotuloCurto={formatarCompetencia(chaveMes(am))}
          anterior={`/?mes=${chaveMes(deslocarMes(am, -1))}`}
          proximo={`/?mes=${chaveMes(deslocarMes(am, 1))}`}
        />
      </PageHeader>
      <main className="flex flex-1 flex-col gap-4 p-4 md:p-6">
        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {/* Vem do Despezzas: carrega à parte para não atrasar o resto. */}
          <Suspense fallback={<SaldoContasCarregando />}>
            <SaldoContas />
          </Suspense>
          <Suspense fallback={<FaturasMesCarregando />}>
            <FaturasMes mes={chaveMes(am)} />
          </Suspense>
          <Suspense
            fallback={
              <FaturasMesCarregando mesProximo={chaveMes(deslocarMes(am, 1))} />
            }
          >
            <FaturasMes mes={chaveMes(deslocarMes(am, 1))} proximo />
          </Suspense>
          <Indicador
            titulo="Receitas do mês"
            valor={receita.lancado}
            detalhe={`Recebido ${formatarBRL(receita.pago)} · planejado ${formatarBRL(receita.planejado)}`}
          />
          <Indicador
            titulo="Despesas do mês"
            valor={despesa.lancado}
            detalhe={`Pago ${formatarBRL(despesa.pago)} · planejado ${formatarBRL(despesa.planejado)}`}
          />
          <Indicador
            titulo="Saldo do mês"
            valor={saldo}
            detalhe={`Planejado ${formatarBRL(saldoPlanejado)}`}
          />
          <Indicador
            titulo="A pagar no mês"
            valor={despesa.lancado - despesa.pago}
            detalhe={`A receber ${formatarBRL(receita.lancado - receita.pago)}`}
          />
        </section>

        <section className="grid gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>Receitas e despesas em {am.ano}</CardTitle>
              <CardDescription>Total lançado por mês</CardDescription>
            </CardHeader>
            <CardContent>
              <FluxoChart dados={fluxo} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Pendentes</CardTitle>
              <CardDescription>
                Ainda não pagos ou recebidos, até o fim do mês
              </CardDescription>
            </CardHeader>
            <CardContent>
              <PendentesList itens={pendentes} />
            </CardContent>
          </Card>
        </section>

        <Card>
          <CardHeader className="flex flex-wrap items-start justify-between gap-2">
            <div className="grid gap-1.5">
              <CardTitle>Fluxo de caixa em {anoCaixa}</CardTitle>
              <CardDescription>
                Entradas e saídas por mês e saldo no fim de cada mês, do{" "}
                <Link href="/caixa" className="underline underline-offset-2">
                  fluxo de caixa
                </Link>
              </CardDescription>
            </div>
            <PeriodoNav
              rotulo={String(anoCaixa)}
              anterior={urlCaixa(anoCaixa - 1)}
              proximo={urlCaixa(anoCaixa + 1)}
              scroll={false}
            />
          </CardHeader>
          <CardContent>
            {caixaVazio ? (
              <p className="text-sm text-muted-foreground">
                Nenhuma entrada ou saída no caixa em {anoCaixa}.
              </p>
            ) : (
              <CaixaChart dados={caixa} />
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Despesas x metas</CardTitle>
            <CardDescription>
              Lançado em {nomeMes(am).toLowerCase()} comparado à meta do{" "}
              <Link
                href={`/planejamento?ano=${am.ano}`}
                className="underline underline-offset-2"
              >
                planejamento
              </Link>
            </CardDescription>
          </CardHeader>
          <CardContent>
            {porCategoria.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Sem despesas lançadas ou metas neste mês.
              </p>
            ) : (
              <ul className="grid gap-x-8 gap-y-4 md:grid-cols-2">
                {porCategoria.map((c) => {
                  const pct =
                    c.meta > 0
                      ? (c.lancado / c.meta) * 100
                      : c.lancado > 0
                        ? 100
                        : 0;
                  const estourou = c.lancado > c.meta;
                  return (
                    <li key={c.id} className="grid gap-1.5">
                      <div className="flex items-baseline justify-between gap-2 text-sm">
                        <span className="font-medium">{c.nome}</span>
                        <span className="tabular-nums text-muted-foreground">
                          {formatarBRL(c.lancado)} /{" "}
                          {c.meta > 0 ? formatarBRL(c.meta) : "sem meta"}
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-muted">
                        <div
                          className={
                            estourou
                              ? "h-full bg-destructive"
                              : "h-full bg-primary"
                          }
                          style={{ width: `${Math.min(pct, 100)}%` }}
                        />
                      </div>
                      {estourou && (
                        <span className="flex items-center gap-1 text-xs text-destructive">
                          <AlertTriangle className="size-3" />
                          {formatarBRL(c.lancado - c.meta)} acima da meta
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      </main>
    </>
  );
}
