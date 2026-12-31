import { Suspense } from "react";
import Link from "next/link";
import { FluxoChart } from "@/components/dashboard/fluxo-chart";
import { MetasMes } from "@/components/dashboard/metas-mes";
import {
  ProximosVencimentos,
  ProximosVencimentosCarregando,
} from "@/components/dashboard/proximos-vencimentos";
import { Indicador, TituloBloco, type Selo } from "@/components/dashboard/indicador";
import {
  FaturasMes,
  FaturasMesCarregando,
} from "@/components/dashboard/faturas-mes";
import {
  SaldoContas,
  SaldoContasCarregando,
  SincronizacaoBancos,
} from "@/components/dashboard/saldo-contas";
import {
  EmprestimosResumo,
  EmprestimosResumoCarregando,
} from "@/components/dashboard/emprestimos-resumo";
import { EsqueletoPagina } from "@/components/esqueleto-pagina";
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
  formatarData,
  hojeISO,
  lerMes,
  nomeMes,
} from "@financas/core/datas";
import { LIMITE_ALERTA_CAIXA } from "@financas/core/caixa/tipos";
import { carregarPlano } from "@financas/core/planejamento/queries";
import { MESES } from "@financas/core/planejamento/tipos";
import {
  caixaMinimoFuturo,
  fluxoCaixaDiarioDoAno,
  fluxoCaixaDoAno,
  saldoNoDia,
} from "@financas/core/caixa/queries";
import {
  metasPorCategoria,
  fluxoDoAno,
  pendentesAte,
  totaisDoMes,
} from "@financas/core/dashboard/queries";
import { formatarBRL } from "@financas/core/format";
import { requireUser } from "@/lib/session";

export default function DashboardPage({ searchParams }: PageProps<"/">) {
  return (
    <Suspense
      fallback={
        <>
          <PageHeader titulo="Dashboard" />
          <EsqueletoPagina cards={4} grafico linhas={6} rotulo="Carregando o dashboard" />
        </>
      }
    >
      <Dashboard searchParams={searchParams} />
    </Suspense>
  );
}

const pct = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });

/** Selo de lançado x meta: despesa acima da meta é ruim; receita abaixo, atenção. */
function seloDaMeta(
  tipo: "receita" | "despesa",
  lancado: number,
  meta: number,
): Selo | null {
  if (!(meta > 0)) return null;
  const fracao = lancado / meta;
  const texto = `${pct.format(fracao * 100)}% da meta`;
  if (tipo === "despesa")
    return { texto, tom: fracao > 1 ? "ruim" : fracao > 0.9 ? "atencao" : "bom" };
  return { texto, tom: fracao >= 1 ? "bom" : "neutro" };
}

async function Dashboard({
  searchParams,
}: Pick<PageProps<"/">, "searchParams">) {
  const user = await requireUser();
  const sp = await searchParams;
  const am = lerMes(sp.mes);
  const hoje = hojeISO();
  const [totais, fluxo, plano, porCategoria, pendentes, caixa, caixaDiario, minimo] =
    await Promise.all([
      totaisDoMes(user.id, am),
      fluxoDoAno(user.id, am.ano),
      carregarPlano(user.id, am.ano),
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
  const fluxoCaixaMes = caixaMes.entradas - caixaMes.saidas;
  const aPagar = despesa.lancado - despesa.pago;
  const aReceber = receita.lancado - receita.pago;
  const mes = chaveMes(am);
  const planejado = MESES.map((_, i) => ({
    mes: i + 1,
    receitas: plano.filter((l) => l.tipo === "receita").reduce((s, l) => s + l.meses[i], 0),
    despesas: plano.filter((l) => l.tipo === "despesa").reduce((s, l) => s + l.meses[i], 0),
  }));
  const minimoAlerta = minimo !== null && minimo.saldo < LIMITE_ALERTA_CAIXA;
  const diferencaSaldo = saldo - saldoPlanejado;

  return (
    <>
      <PageHeader atualizar titulo="Dashboard">
        <Suspense fallback={null}>
          <SincronizacaoBancos userId={user.id} />
        </Suspense>
        <PeriodoNav
          rotulo={nomeMes(am)}
          rotuloCurto={formatarCompetencia(mes)}
          anterior={`/?mes=${chaveMes(deslocarMes(am, -1))}`}
          proximo={`/?mes=${chaveMes(deslocarMes(am, 1))}`}
        />
      </PageHeader>
      <main className="flex flex-1 flex-col gap-4 p-4 md:p-6">
        <TituloBloco descricao={nomeMes(am)}>Este mês</TituloBloco>
        {/* Os que importam para decidir, em destaque. */}
        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {/* Vem do Despezzas: carrega à parte para não atrasar o resto. */}
          <Suspense fallback={<SaldoContasCarregando />}>
            <SaldoContas userId={user.id} />
          </Suspense>
          <Indicador
            destaque
            titulo="Saldo do mês"
            valor={formatarBRL(saldo)}
            tom={saldo < 0 ? "negativo" : "normal"}
            selo={
              saldoPlanejado
                ? {
                    texto: `${diferencaSaldo >= 0 ? "+" : "−"}${formatarBRL(Math.abs(diferencaSaldo))}`,
                    tom: diferencaSaldo >= 0 ? "bom" : "ruim",
                  }
                : null
            }
            detalhe={`Planejado ${formatarBRL(saldoPlanejado)} · receitas menos despesas`}
            href={`/lancamentos?mes=${mes}`}
          />
          <Indicador
            destaque
            titulo="Despesas do mês"
            valor={formatarBRL(despesa.lancado)}
            selo={seloDaMeta("despesa", despesa.lancado, despesa.planejado)}
            detalhe={`Pago ${formatarBRL(despesa.pago)} · planejado ${formatarBRL(despesa.planejado)}`}
            href={`/lancamentos?mes=${mes}&tipo=despesa`}
          />
          <Indicador
            destaque
            titulo="Caixa mínimo futuro"
            valor={minimo ? formatarBRL(minimo.saldo) : "—"}
            tom={
              minimo && minimo.saldo < 0
                ? "negativo"
                : minimoAlerta
                  ? "atencao"
                  : "normal"
            }
            selo={
              minimoAlerta
                ? { texto: `abaixo de ${formatarBRL(LIMITE_ALERTA_CAIXA)}`, tom: "atencao" }
                : null
            }
            detalhe={
              minimo
                ? `O menor saldo previsto no caixa, em ${formatarData(minimo.data)}`
                : "Nada previsto no caixa depois de hoje"
            }
            href="/projecao"
          />
        </section>
        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Indicador
            titulo="Receitas do mês"
            valor={formatarBRL(receita.lancado)}
            selo={seloDaMeta("receita", receita.lancado, receita.planejado)}
            detalhe={`Recebido ${formatarBRL(receita.pago)} · planejado ${formatarBRL(receita.planejado)}`}
            href={`/lancamentos?mes=${mes}&tipo=receita`}
          />
          <Suspense fallback={<FaturasMesCarregando />}>
            <FaturasMes userId={user.id} mes={mes} />
          </Suspense>
          <Suspense
            fallback={
              <FaturasMesCarregando mesProximo={chaveMes(deslocarMes(am, 1))} />
            }
          >
            <FaturasMes userId={user.id} mes={chaveMes(deslocarMes(am, 1))} proximo />
          </Suspense>
          <Indicador
            titulo="Fluxo de caixa do mês"
            valor={formatarBRL(fluxoCaixaMes)}
            tom={fluxoCaixaMes < 0 ? "negativo" : fluxoCaixaMes > 0 ? "positivo" : "normal"}
            detalhe={[
              `Entradas ${formatarBRL(caixaMes.entradas)}`,
              `saídas ${formatarBRL(caixaMes.saidas)}`,
              caixaMes.saldo !== null
                ? `saldo no fim ${formatarBRL(caixaMes.saldo)}`
                : null,
            ]
              .filter(Boolean)
              .join(" · ")}
            href={`/caixa?mes=${mes}`}
          />
          {/* Só quando há algo em aberto: zerado no fim do mês não diz nada. */}
          {(aPagar > 0 || aReceber > 0) && (
            <Indicador
              titulo="A pagar no mês"
              valor={formatarBRL(aPagar)}
              tom={aPagar > 0 ? "atencao" : "normal"}
              detalhe={`A receber ${formatarBRL(aReceber)}`}
              href={`/lancamentos?mes=${mes}&status=pendente`}
            />
          )}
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

        <TituloBloco descricao="o que vence e as parcelas em andamento">
          Próximos dias
        </TituloBloco>
        <section className="grid gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>Próximos vencimentos</CardTitle>
              <CardDescription>
                Lançamentos pendentes, faturas, parcelas e assinaturas
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Suspense fallback={<ProximosVencimentosCarregando pendentes={pendentes} />}>
                <ProximosVencimentos userId={user.id} hoje={hoje} pendentes={pendentes} />
              </Suspense>
            </CardContent>
          </Card>
          <div className="flex min-w-0 flex-col gap-4">
            <Suspense fallback={<EmprestimosResumoCarregando />}>
              <EmprestimosResumo userId={user.id} />
            </Suspense>
          </div>
        </section>

        <TituloBloco descricao={String(am.ano)}>O ano</TituloBloco>
        <section className="grid gap-4 xl:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Receitas e despesas em {am.ano}</CardTitle>
              <CardDescription>
                Total lançado por mês e o planejado. Clique num mês para vê-lo.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <FluxoChart dados={fluxo} planejado={planejado} ano={am.ano} mes={am.mes} />
            </CardContent>
          </Card>

          <Card>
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
        </section>
      </main>
    </>
  );
}
