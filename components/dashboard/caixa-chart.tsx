"use client";

import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  XAxis,
  YAxis,
} from "recharts";
import { Button } from "@/components/ui/button";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import type { ResumoDiaCaixa } from "@/lib/caixa/tipos";
import { nomeDia } from "@/lib/datas";
import { formatarBRL, formatarBRLCompacto } from "@/lib/format";
import { MESES } from "@/lib/planejamento/tipos";

// Mesma paleta validada dos outros gráficos: entradas = receitas (azul), saídas =
// despesas (laranja); saldo em tinta neutra. O saldo previsto (depois de hoje) é a
// mesma linha, tracejada.
const config = {
  entradas: { label: "Entradas", theme: { light: "#257de0", dark: "#338ced" } },
  saidas: { label: "Saídas", theme: { light: "#f47230", dark: "#e76624" } },
  saldo: { label: "Saldo", theme: { light: "#3d3d3d", dark: "#c2c2c2" } },
  previsto: {
    label: "Saldo previsto",
    theme: { light: "#3d3d3d", dark: "#c2c2c2" },
  },
} satisfies ChartConfig;

/** Quantos meses o gráfico mostra de cada vez (o ano todo, dia a dia, fica denso). */
const JANELA = 3;

type Ponto = {
  dia: string;
  entradas: number | null;
  saidas: number | null; // negativo: as barras de saída descem
  saldo: number | null;
  previsto: number | null;
};

const mesDe = (dia: string) => Number(dia.slice(5, 7)) - 1;

export function CaixaChart({
  dados,
  hoje,
  mes,
}: {
  /** O ano inteiro, dia a dia. */
  dados: ResumoDiaCaixa[];
  hoje: string;
  /** Mês (1–12) em foco no dashboard: a janela começa em volta dele. */
  mes: number;
}) {
  const ultimoInicio = 12 - JANELA;
  const [inicio, setInicio] = useState(() =>
    Math.min(Math.max(mes - 2, 0), ultimoInicio),
  );

  const pontos = useMemo<Ponto[]>(
    () =>
      dados
        .filter((d) => {
          const m = mesDe(d.dia);
          return m >= inicio && m < inicio + JANELA;
        })
        .map((d) => ({
          dia: d.dia,
          entradas: d.entradas || null,
          saidas: d.saidas ? -d.saidas : null,
          // Hoje entra nas duas, para a linha tracejada continuar a cheia.
          saldo: d.dia <= hoje ? d.saldo : null,
          previsto: d.dia >= hoje ? d.saldo : null,
        })),
    [dados, inicio, hoje],
  );
  // Marcas do eixo: dias 1 e 15 de cada mês.
  const marcas = pontos
    .map((p) => p.dia)
    .filter((d) => d.endsWith("-01") || d.endsWith("-15"));
  const hojeVisivel = pontos.some((p) => p.dia === hoje);
  const ano = dados[0]?.dia.slice(0, 4);
  const rotulo = `${MESES[inicio]} – ${MESES[inicio + JANELA - 1]} ${ano}`;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-end gap-1">
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={() => setInicio((i) => Math.max(i - 1, 0))}
          disabled={inicio === 0}
          aria-label="Mês anterior"
        >
          <ChevronLeft />
        </Button>
        <span
          className="min-w-32 text-center text-sm font-medium tabular-nums"
          aria-live="polite"
        >
          {rotulo}
        </span>
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={() => setInicio((i) => Math.min(i + 1, ultimoInicio))}
          disabled={inicio === ultimoInicio}
          aria-label="Próximo mês"
        >
          <ChevronRight />
        </Button>
      </div>
      <ChartContainer config={config} className="aspect-auto h-72 w-full">
        <ComposedChart
          data={pontos}
          margin={{ left: 4, right: 4, top: 8 }}
          stackOffset="sign"
          barCategoryGap={1}
        >
          <CartesianGrid vertical={false} />
          <XAxis
            dataKey="dia"
            ticks={marcas}
            interval="preserveStart"
            minTickGap={16}
            tickLine={false}
            axisLine={false}
            tickMargin={8}
            tickFormatter={(d: string) =>
              `${Number(d.slice(8))} ${MESES[mesDe(d)].toLowerCase()}`
            }
          />
          <YAxis
            tickLine={false}
            axisLine={false}
            width={88}
            tickFormatter={(v: number) => formatarBRLCompacto(v)}
          />
          <ReferenceLine y={0} stroke="var(--border)" strokeWidth={1.5} />
          {hojeVisivel && (
            <ReferenceLine
              x={hoje}
              stroke="var(--muted-foreground)"
              strokeDasharray="2 3"
              label={{
                value: "hoje",
                position: "insideTopLeft",
                fill: "var(--muted-foreground)",
                fontSize: 11,
              }}
            />
          )}
          <ChartTooltip
            cursor={{ fillOpacity: 0.5 }}
            content={
              <ChartTooltipContent
                labelFormatter={(_, payload) => {
                  const dia = (payload?.[0]?.payload as Ponto | undefined)?.dia;
                  return dia ? nomeDia(dia) : "";
                }}
                formatter={(valor, nome, item) => {
                  // Hoje as duas linhas têm o mesmo valor: mostra só o saldo.
                  if (
                    nome === "previsto" &&
                    (item.payload as Ponto).saldo !== null
                  )
                    return null;
                  return (
                    <div className="flex w-full items-center gap-2">
                      <span
                        className="size-2.5 shrink-0 rounded-[2px]"
                        style={{ background: item.color }}
                      />
                      <span className="text-muted-foreground">
                        {config[nome as keyof typeof config]?.label}
                      </span>
                      <span className="ml-auto font-medium tabular-nums">
                        {formatarBRL(Math.abs(Number(valor)))}
                      </span>
                    </div>
                  );
                }}
              />
            }
          />
          <ChartLegend content={<ChartLegendContent />} itemSorter={null} />
          <Bar
            dataKey="entradas"
            stackId="mov"
            fill="var(--color-entradas)"
            radius={[2, 2, 0, 0]}
            maxBarSize={8}
            isAnimationActive={false}
          />
          <Bar
            dataKey="saidas"
            stackId="mov"
            fill="var(--color-saidas)"
            radius={[2, 2, 0, 0]}
            maxBarSize={8}
            isAnimationActive={false}
          />
          <Line
            dataKey="saldo"
            type="stepAfter"
            stroke="var(--color-saldo)"
            strokeWidth={2}
            dot={false}
            activeDot={{ r: 4 }}
            connectNulls={false}
            isAnimationActive={false}
          />
          <Line
            dataKey="previsto"
            type="stepAfter"
            stroke="var(--color-previsto)"
            strokeWidth={2}
            strokeDasharray="5 4"
            dot={false}
            activeDot={{ r: 4 }}
            connectNulls={false}
            isAnimationActive={false}
          />
        </ComposedChart>
      </ChartContainer>
    </div>
  );
}
