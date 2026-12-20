import { Suspense } from "react";
import Link from "next/link";
import { FluxoChart } from "@/components/dashboard/fluxo-chart";
import { MetasMes } from "@/components/dashboard/metas-mes";
import { PendentesList } from "@/components/dashboard/pendentes-list";
import {
  FaturasMes,
  FaturasMesCarregando,
} from "@/components/dashboard/faturas-mes";
import {
  SaldoContas,
  SaldoContasCarregando,
} from "@/components/dashboard/saldo-contas";
import {
  EmprestimosResumo,
  EmprestimosResumoCarregando,
} from "@/components/dashboard/emprestimos-resumo";
import {
  EstoqueResumo,
  EstoqueResumoCarregando,
} from "@/components/dashboard/estoque-resumo";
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
import {
  caixaMinimoFuturo,
  fluxoCaixaDiarioDoAno,
  fluxoCaixaDoAno,
  saldoNoDia,
} from "@/lib/caixa/queries";
import {
  metasPorCategoria,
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
  href,
}: {
  titulo: string;
  valor: number;
  detalhe: string;
  /** Torna o cartão inteiro um link. */
  href?: string;
}) {
  return (
    <Card size="sm" className={href ? "relative" : undefined}>
      <CardHeader>
        <CardDescription>
          {href ? (
            <Link href={href} className="after:absolute after:inset-0">
              {titulo}
            </Link>
          ) : (
            titulo
          )}
        </CardDescription>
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
  const hoje = hojeISO();
  const [totais, fluxo, porCategoria, pendentes, caixa, caixaDiario, minimo] = await Promise.all([
    totaisDoMes(user.id, am),
    fluxoDoAno(user.id, am.ano),
    metasPorCategoria(user.id, am),
    pendentesAte(user.id, am),
    fluxoCaixaDoAno(user.id, am.ano, hoje.slice(0, 7)),
    fluxoCaixaDiarioDoAno(user.id, am.ano, hoje),
    saldoNoDia(user.id, hoje).then((s) => caixaMinimoFuturo(user.id, hoje, s)),
  ]);
  const caixaMes = caixa[am.mes - 1];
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
            <SaldoContas userId={user.id} />
          </Suspense>
          <Suspense fallback={<FaturasMesCarregando />}>
            <FaturasMes userId={user.id} mes={chaveMes(am)} />
          </Suspense>
          <Suspense
            fallback={
              <FaturasMesCarregando mesProximo={chaveMes(deslocarMes(am, 1))} />
            }
          >
            <FaturasMes userId={user.id} mes={chaveMes(deslocarMes(am, 1))} proximo />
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
          <Indicador
            titulo="Fluxo de caixa do mês"
            valor={caixaMes.entradas - caixaMes.saidas}
            detalhe={[
              `Entradas ${formatarBRL(caixaMes.entradas)}`,
              `saídas ${formatarBRL(caixaMes.saidas)}`,
              caixaMes.saldo !== null
                ? `saldo no fim ${formatarBRL(caixaMes.saldo)}`
                : null,
            ]
              .filter(Boolean)
              .join(" · ")}
            href={`/caixa?mes=${chaveMes(am)}`}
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

        <section className="grid gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>Fluxo de caixa em {am.ano}</CardTitle>
              <CardDescription>
                Entradas, saídas e saldo no fim de cada dia, do{" "}
                <Link href="/caixa" className="underline underline-offset-2">
                  fluxo de caixa
                </Link>
              </CardDescription>
            </CardHeader>
            <CardContent>
              {caixaVazio ? (
                <p className="text-sm text-muted-foreground">
                  Nenhuma entrada ou saída no caixa em {am.ano}.
                </p>
              ) : (
                <CaixaChart dados={caixaDiario} hoje={hoje} mes={am.mes} minimo={minimo} />
              )}
            </CardContent>
          </Card>

          <div className="flex min-w-0 flex-col gap-4">
            <Suspense fallback={<EmprestimosResumoCarregando />}>
              <EmprestimosResumo userId={user.id} />
            </Suspense>
            <Suspense fallback={<EstoqueResumoCarregando />}>
              <EstoqueResumo userId={user.id} />
            </Suspense>
          </div>
        </section>

        <Card>
          <CardHeader>
            <CardTitle>Metas do mês</CardTitle>
            <CardDescription>
              Lançado em {nomeMes(am).toLowerCase()} (por competência)
              comparado à meta do{" "}
              <Link
                href={`/planejamento?ano=${am.ano}`}
                className="underline underline-offset-2"
              >
                planejamento
              </Link>
            </CardDescription>
          </CardHeader>
          <CardContent>
            <MetasMes categorias={porCategoria} />
          </CardContent>
        </Card>
      </main>
    </>
  );
}
