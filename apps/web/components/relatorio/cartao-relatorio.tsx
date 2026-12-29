"use client";

import { ChevronLeft, ChevronRight, Search, X } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, XAxis, YAxis } from "recharts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  ChartContainer,
  ChartStyle,
  ChartTooltip,
  type ChartConfig,
} from "@/components/ui/chart";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useIsMobile } from "@/hooks/use-mobile";
import { formatarData } from "@financas/core/datas";
import { formatarBRL, formatarBRLCompacto } from "@financas/core/format";
import { MESES } from "@financas/core/planejamento/tipos";
import type { LancamentoCartao } from "@financas/core/relatorio/tipos";
import { cn } from "@/lib/utils";

// Uma grandeza só (valor no cartão): um matiz, o primeiro da paleta categórica.
const config = {
  cartao: { label: "Cartão", theme: { light: "#257de0", dark: "#338ced" } },
} satisfies ChartConfig;

const pct = new Intl.NumberFormat("pt-BR", {
  style: "percent",
  maximumFractionDigits: 1,
});
const soma = (ls: LancamentoCartao[]) => ls.reduce((s, l) => s + l.valor, 0);
const normalizar = (t: string) =>
  t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Parcela (k/n) e "Pendente" (ainda não pago). */
function Selos({ l }: { l: LancamentoCartao }) {
  return (
    <>
      {(l.totalParcelas ?? 0) > 1 && (
        <Badge variant="secondary" className="shrink-0">
          {l.parcela}/{l.totalParcelas}
        </Badge>
      )}
      {!l.pago && (
        <Badge variant="outline" className="shrink-0">
          Pendente
        </Badge>
      )}
    </>
  );
}

type PontoMes = { i: number; mes: string; total: number; qtd: number };

/**
 * Gastos no cartão de crédito num mês: lançamentos de despesa com forma de
 * pagamento "cartão", pela competência (cada parcela no seu mês).
 */
export function CartaoRelatorio({
  lancamentos,
  ano,
  mesAtual,
  despesasPorMes,
}: {
  lancamentos: LancamentoCartao[];
  ano: number;
  /** 1..12 no ano corrente; 0 = ano futuro; 13 = ano passado. */
  mesAtual: number;
  /** Total de despesas (todas as formas) de cada mês, para a participação. */
  despesasPorMes: number[];
}) {
  const [mes, setMes] = useState(() =>
    mesAtual === 0 ? 0 : mesAtual === 13 ? 11 : mesAtual - 1,
  );
  const [busca, setBusca] = useState("");
  // Categoria clicada na lista "Por categoria": filtra os lançamentos abaixo.
  const [categoria, setCategoria] = useState<string | null>(null);
  const celular = useIsMobile();
  const idCores = `cartao-${useId().replace(/:/g, "")}`;

  const porMes: PontoMes[] = useMemo(
    () =>
      MESES.map((nome, i) => {
        const ls = lancamentos.filter((l) => l.mes === i);
        return { i, mes: nome, total: soma(ls), qtd: ls.length };
      }),
    [lancamentos],
  );
  const doMes = useMemo(
    () => lancamentos.filter((l) => l.mes === mes),
    [lancamentos, mes],
  );
  const total = porMes[mes].total;
  const anterior =
    mes === 0
      ? soma(lancamentos.filter((l) => l.mes === -1))
      : porMes[mes - 1].total;
  const variacao = anterior > 0 ? total / anterior - 1 : null;
  const despesas = despesasPorMes[mes] ?? 0;
  const parcelados = doMes.filter((l) => (l.totalParcelas ?? 0) > 1);
  const maior = doMes.reduce<LancamentoCartao | null>(
    (m, l) => (!m || l.valor > m.valor ? l : m),
    null,
  );

  const categorias = useMemo(() => {
    const mapa = new Map<string, { valor: number; qtd: number }>();
    for (const l of doMes) {
      const c = mapa.get(l.categoria) ?? { valor: 0, qtd: 0 };
      c.valor += l.valor;
      c.qtd += 1;
      mapa.set(l.categoria, c);
    }
    return [...mapa.entries()]
      .map(([nome, c]) => ({ nome, ...c }))
      .sort((a, b) => b.valor - a.valor);
  }, [doMes]);
  const maxCategoria = Math.max(0, ...categorias.map((c) => c.valor));

  const termo = normalizar(busca.trim());
  const filtrando = Boolean(termo || categoria);
  const visiveis = doMes.filter(
    (l) =>
      (!categoria || l.categoria === categoria) &&
      (!termo ||
        normalizar(l.descricao).includes(termo) ||
        normalizar(l.categoria).includes(termo)),
  );

  const nomeMes = `${MESES[mes]}/${ano}`;
  const itensMes = Object.fromEntries(
    MESES.map((m, i) => [String(i), `${m}/${ano}`]),
  );
  const indicadores: [string, string, string][] = [
    [
      "Total no cartão",
      formatarBRL(total),
      variacao === null
        ? anterior === 0 && total > 0
          ? "sem gastos no mês anterior"
          : "—"
        : `${variacao >= 0 ? "+" : ""}${pct.format(variacao)} vs. ${mes === 0 ? `Dez/${ano - 1}` : MESES[mes - 1]} (${formatarBRL(anterior)})`,
    ],
    [
      "Lançamentos",
      String(doMes.length),
      parcelados.length
        ? `${parcelados.length} parcela${parcelados.length > 1 ? "s" : ""} de compras parceladas`
        : "nenhum parcelado",
    ],
    [
      "Parte dos gastos",
      despesas > 0 ? pct.format(total / despesas) : "—",
      `de ${formatarBRL(despesas)} em despesas no mês`,
    ],
    [
      "Maior lançamento",
      maior ? formatarBRL(maior.valor) : "—",
      maior ? maior.descricao : "nenhum lançamento",
    ],
  ];

  return (
    <div data-chart={idCores} className="flex flex-col gap-4">
      <ChartStyle id={idCores} config={config} />
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="Mês anterior"
            disabled={mes === 0}
            onClick={() => setMes(mes - 1)}
          >
            <ChevronLeft />
          </Button>
          <Select
            items={itensMes}
            value={String(mes)}
            onValueChange={(v) => setMes(Number(v ?? mes))}
          >
            <SelectTrigger size="sm" className="w-32" aria-label="Mês">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(itensMes).map(([v, nome]) => (
                <SelectItem key={v} value={v}>
                  {nome}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="Próximo mês"
            disabled={mes === 11}
            onClick={() => setMes(mes + 1)}
          >
            <ChevronRight />
          </Button>
        </div>
        <span className="text-xs text-muted-foreground">
          Despesas com pagamento no cartão, pela competência (cada parcela no
          seu mês), pagas ou não.
        </span>
      </div>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {indicadores.map(([titulo, valor, detalhe]) => (
          <Card key={titulo} size="sm">
            <CardHeader>
              <CardDescription>{titulo}</CardDescription>
              <CardTitle className="text-2xl tabular-nums">{valor}</CardTitle>
            </CardHeader>
            <CardContent
              className="truncate text-xs text-muted-foreground"
              title={detalhe}
            >
              {detalhe}
            </CardContent>
          </Card>
        ))}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Por categoria · {nomeMes}</CardTitle>
            <CardDescription>
              Quanto de cada categoria foi no cartão. Clique numa para filtrar
              os lançamentos.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {!categorias.length ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                Nenhum gasto no cartão em {nomeMes}.
              </p>
            ) : (
              <ul
                className="grid gap-1 text-sm"
                aria-label="Categorias no cartão"
              >
                {categorias.map((c) => (
                  <li key={c.nome}>
                    <button
                      type="button"
                      aria-pressed={categoria === c.nome}
                      onClick={() =>
                        setCategoria((atual) =>
                          atual === c.nome ? null : c.nome,
                        )
                      }
                      className={cn(
                        "grid w-full gap-1 rounded-md px-2 py-1.5 text-left transition-opacity outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50",
                        categoria === c.nome && "bg-muted font-medium",
                        categoria && categoria !== c.nome && "opacity-45",
                      )}
                    >
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="truncate" title={c.nome}>
                          {c.nome}
                          <span className="ml-1.5 text-xs text-muted-foreground">
                            {c.qtd} {c.qtd === 1 ? "lançamento" : "lançamentos"}
                          </span>
                        </span>
                        <span className="shrink-0 tabular-nums">
                          {formatarBRL(c.valor)}
                          <span className="ml-2 inline-block w-12 text-right text-xs text-muted-foreground">
                            {pct.format(total > 0 ? c.valor / total : 0)}
                          </span>
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-muted">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${maxCategoria > 0 ? Math.max(1, (c.valor / maxCategoria) * 100) : 0}%`,
                            background: "var(--color-cartao)",
                          }}
                        />
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Cartão mês a mês · {ano}</CardTitle>
            <CardDescription>
              Total de {formatarBRL(porMes.reduce((s, p) => s + p.total, 0))} no
              ano. Clique numa barra para ver o mês.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ChartContainer config={config} className="aspect-auto h-64 w-full">
              <BarChart
                data={porMes}
                margin={{ left: 4, right: 12, top: 8 }}
                barCategoryGap="22%"
              >
                <CartesianGrid vertical={false} />
                <XAxis
                  dataKey="mes"
                  tickLine={false}
                  axisLine={false}
                  tickMargin={8}
                  interval={celular ? 1 : 0}
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  width={76}
                  tickFormatter={(v: number) => formatarBRLCompacto(v)}
                />
                <ChartTooltip
                  cursor={{ fill: "var(--muted)", opacity: 0.6 }}
                  content={({ active, payload }) => {
                    const p = active
                      ? (payload?.[0]?.payload as PontoMes | undefined)
                      : null;
                    if (!p) return null;
                    const d = despesasPorMes[p.i] ?? 0;
                    return (
                      <div className="grid min-w-40 gap-1 rounded-lg border bg-background px-2.5 py-1.5 text-xs shadow-xl">
                        <span className="font-medium">
                          {MESES[p.i]}/{ano}
                        </span>
                        <div className="flex justify-between gap-4 tabular-nums">
                          <span className="text-muted-foreground">Cartão</span>
                          <span>{formatarBRL(p.total)}</span>
                        </div>
                        <div className="flex justify-between gap-4 tabular-nums">
                          <span className="text-muted-foreground">
                            Lançamentos
                          </span>
                          <span>{p.qtd}</span>
                        </div>
                        {d > 0 && (
                          <div className="flex justify-between gap-4 tabular-nums">
                            <span className="text-muted-foreground">
                              Dos gastos
                            </span>
                            <span>{pct.format(p.total / d)}</span>
                          </div>
                        )}
                      </div>
                    );
                  }}
                />
                <Bar
                  dataKey="total"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={40}
                  isAnimationActive={false}
                  className="cursor-pointer"
                  onClick={(d) => {
                    const p = d.payload as PontoMes | undefined;
                    if (p) setMes(p.i);
                  }}
                >
                  {porMes.map((p) => (
                    <Cell
                      key={p.i}
                      fill="var(--color-cartao)"
                      opacity={p.i === mes ? 1 : 0.35}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ChartContainer>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-3">
          <div className="grid gap-1">
            <CardTitle>Lançamentos no cartão · {nomeMes}</CardTitle>
            <CardDescription>
              {filtrando
                ? `${visiveis.length} de ${doMes.length} lançamentos`
                : `${doMes.length} ${doMes.length === 1 ? "lançamento" : "lançamentos"}`}
            </CardDescription>
          </div>
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            {categoria && (
              <Button
                variant="secondary"
                size="sm"
                className="max-w-full"
                aria-label={`Remover filtro da categoria ${categoria}`}
                onClick={() => setCategoria(null)}
              >
                <span className="truncate">{categoria}</span>
                <X />
              </Button>
            )}
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                onKeyDown={(e) => e.key === "Escape" && setBusca("")}
                placeholder="Filtrar descrição ou categoria"
                aria-label="Filtrar lançamentos"
                className="h-8 pr-8 pl-8"
              />
              {busca && (
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label="Limpar filtro"
                  className="absolute top-1/2 right-1 -translate-y-1/2"
                  onClick={() => setBusca("")}
                >
                  <X />
                </Button>
              )}
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {!visiveis.length ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              {doMes.length
                ? categoria && !doMes.some((l) => l.categoria === categoria)
                  ? `Nenhum lançamento de ${categoria} em ${nomeMes}.`
                  : "Nenhum lançamento corresponde ao filtro."
                : `Nenhum gasto no cartão em ${nomeMes}.`}
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-14 md:w-24">Data</TableHead>
                  <TableHead>Descrição</TableHead>
                  <TableHead className="hidden md:table-cell">
                    Categoria
                  </TableHead>
                  <TableHead className="text-right">Valor</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visiveis.map((l) => (
                  <TableRow key={l.id}>
                    <TableCell className="tabular-nums text-muted-foreground">
                      {/* No celular sem o ano (já está no título). */}
                      <span className="md:hidden">
                        {formatarData(l.data).slice(0, 5)}
                      </span>
                      <span className="hidden md:inline">
                        {formatarData(l.data)}
                      </span>
                    </TableCell>
                    <TableCell className="w-full max-w-0">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="min-w-16 truncate" title={l.descricao}>
                          {l.descricao}
                        </span>
                        <span className="hidden shrink-0 gap-2 md:flex">
                          <Selos l={l} />
                        </span>
                      </div>
                      {/* No celular, categoria e selos vão para a 2ª linha. */}
                      <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs text-muted-foreground md:hidden">
                        <span className="max-w-full truncate">
                          {l.categoria}
                        </span>
                        <Selos l={l} />
                      </div>
                    </TableCell>
                    <TableCell className="hidden max-w-48 truncate md:table-cell">
                      {l.categoria}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatarBRL(l.valor)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
              <TableFooter>
                <TableRow>
                  <TableCell colSpan={2} className="md:hidden">
                    Total{filtrando && " filtrado"}
                  </TableCell>
                  <TableCell colSpan={3} className="hidden md:table-cell">
                    Total{filtrando && " filtrado"}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatarBRL(soma(visiveis))}
                  </TableCell>
                </TableRow>
              </TableFooter>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
