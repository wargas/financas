"use client";

import { useState } from "react";
import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { formatarBRL, formatarBRLCompacto } from "@/lib/format";
import { MESES } from "@/lib/planejamento/tipos";
import { cn } from "@/lib/utils";

// Paleta categórica validada (ordem fixa; a cor segue o cartão, não a posição no ranking).
const PALETA = [
  { light: "#257de0", dark: "#338ced" },
  { light: "#f47230", dark: "#e76624" },
  { light: "#00b894", dark: "#00a888" },
  { light: "#f2a600", dark: "#d28e05" },
  { light: "#ee7fac", dark: "#e24d8b" },
  { light: "#008a17", dark: "#0aac23" },
  { light: "#6a4ce2", dark: "#9887ef" },
  { light: "#ec4647", dark: "#eb6263" },
];
const TOTAL = { light: "#3d3d3d", dark: "#c2c2c2" };

export type SerieCartao = {
  id: string;
  nome: string;
  /** Valor da fatura em cada mês (jan…dez); null = sem fatura. */
  valores: (number | null)[];
};

/** Mais cartões que cores: os últimos viram "Outros cartões". */
function agrupar(series: SerieCartao[]): SerieCartao[] {
  if (series.length <= PALETA.length) return series;
  const resto = series.slice(PALETA.length - 1);
  return [
    ...series.slice(0, PALETA.length - 1),
    {
      id: "outros",
      nome: `Outros ${resto.length} cartões`,
      valores: MESES.map((_, i) => somar(resto.map((s) => s.valores[i]))),
    },
  ];
}

const somar = (valores: (number | null)[]) =>
  valores.some((v) => v != null)
    ? valores.reduce<number>((s, v) => s + (v ?? 0), 0)
    : null;

/**
 * Valor das faturas por mês em linhas. "total": uma linha com a soma dos cartões;
 * "cartoes": uma linha por cartão (escala própria, sem o total achatando as linhas).
 */
function FaturasChart({
  series: todas,
  modo,
}: {
  series: SerieCartao[];
  modo: "total" | "cartoes";
}) {
  const series: SerieCartao[] =
    modo === "total"
      ? [
          {
            id: "total",
            nome: "Total",
            valores: MESES.map((_, m) => somar(todas.map((s) => s.valores[m]))),
          },
        ]
      : agrupar(todas);
  // Chaves próprias: ids do Despezzas podem ter caracteres que não servem em variável CSS.
  const chave = (i: number) => `c${i}`;
  const config: ChartConfig = Object.fromEntries(
    series.map((s, i) => [
      chave(i),
      { label: s.nome, theme: modo === "total" ? TOTAL : PALETA[i] },
    ]),
  );
  const dados = MESES.map((nome, m) => ({
    nome,
    ...Object.fromEntries(series.map((s, i) => [chave(i), s.valores[m]])),
  }));
  const varios = series.length > 1;

  return (
    <ChartContainer config={config} className="aspect-auto h-64 w-full md:h-72">
      <LineChart data={dados} margin={{ left: 4, right: 12, top: 8 }}>
        <CartesianGrid vertical={false} />
        <XAxis
          dataKey="nome"
          tickLine={false}
          axisLine={false}
          tickMargin={8}
        />
        <YAxis
          tickLine={false}
          axisLine={false}
          width={76}
          tickFormatter={(v: number) => formatarBRLCompacto(v)}
        />
        <ChartTooltip
          content={
            <ChartTooltipContent
              formatter={(valor, nome, item) => (
                <div className="flex w-full items-center gap-2">
                  <span
                    className="size-2.5 shrink-0 rounded-[2px]"
                    style={{ background: item.color }}
                  />
                  <span className="text-muted-foreground">
                    {config[nome as string]?.label}
                  </span>
                  <span className="ml-auto pl-3 font-medium tabular-nums">
                    {formatarBRL(Number(valor))}
                  </span>
                </div>
              )}
            />
          }
        />
        {varios && (
          <ChartLegend content={<ChartLegendContent className="flex-wrap" />} />
        )}
        {series.map((s, i) => (
          <Line
            key={s.id}
            dataKey={chave(i)}
            type="linear"
            stroke={`var(--color-${chave(i)})`}
            strokeWidth={2}
            dot={{
              r: 4,
              fill: `var(--color-${chave(i)})`,
              stroke: "var(--background)",
              strokeWidth: 2,
            }}
            activeDot={{ r: 5, stroke: "var(--background)", strokeWidth: 2 }}
            isAnimationActive={false}
          />
        ))}
      </LineChart>
    </ChartContainer>
  );
}

type Visao = "agrupados" | "cartoes";

/** Cartão do gráfico, com a escolha entre o total do mês e uma linha por cartão. */
export function FaturasGrafico({
  series,
  ano,
}: {
  series: SerieCartao[];
  ano: number;
}) {
  const [visao, setVisao] = useState<Visao>("agrupados");
  // Com um cartão só, o total é a própria linha do cartão.
  const modo = series.length > 1 && visao === "agrupados" ? "total" : "cartoes";
  return (
    <Card>
      <CardHeader className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <CardTitle>Faturas por mês de vencimento · {ano}</CardTitle>
          <CardDescription>
            {modo === "total"
              ? "Soma de todos os cartões em cada mês."
              : "Uma linha por cartão. Meses sem fatura ficam em branco."}
          </CardDescription>
        </div>
        {series.length > 1 && (
          <div
            className="inline-flex rounded-lg bg-muted p-0.5"
            role="radiogroup"
            aria-label="Exibir"
          >
            {(
              [
                ["agrupados", "Agrupados"],
                ["cartoes", "Por cartão"],
              ] as const
            ).map(([v, nome]) => (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={visao === v}
                onClick={() => setVisao(v)}
                className={cn(
                  "rounded-md px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors",
                  visao === v && "bg-background text-foreground shadow-sm",
                )}
              >
                {nome}
              </button>
            ))}
          </div>
        )}
      </CardHeader>
      <CardContent>
        <FaturasChart series={series} modo={modo} />
      </CardContent>
    </Card>
  );
}
