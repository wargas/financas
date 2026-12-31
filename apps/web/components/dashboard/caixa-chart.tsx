"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, TriangleAlert } from "lucide-react";
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceDot,
  ReferenceLine,
  XAxis,
  YAxis,
} from "recharts";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  ChartContainer,
  ChartLegend,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { LIMITE_ALERTA_CAIXA, type ResumoDiaCaixa } from "@financas/core/caixa/tipos";
import { formatarData, nomeDia } from "@financas/core/datas";
import { formatarBRL, formatarBRLCompacto } from "@financas/core/format";
import { MESES } from "@financas/core/planejamento/tipos";
import { cn } from "@/lib/utils";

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
  // Só para o ponto do caixa mínimo abaixo do limite (fora da legenda).
  alerta: { label: "Alerta", theme: { light: "#d97706", dark: "#fbbf24" } },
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
  minimo,
}: {
  /** O ano inteiro, dia a dia. */
  dados: ResumoDiaCaixa[];
  hoje: string;
  /** Mês (1–12) em foco no dashboard: a janela começa em volta dele. */
  mes: number;
  /** Dia futuro com o menor saldo (o mesmo do fluxo de caixa); null = nada depois de hoje. */
  minimo: { data: string; saldo: number } | null;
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
  const alerta = minimo !== null && minimo.saldo < LIMITE_ALERTA_CAIXA;
  const minimoVisivel =
    minimo !== null && pontos.some((p) => p.dia === minimo.data);
  // Leva a janela até o mínimo: no mesmo ano muda a janela; noutro, abre o dashboard daquele mês.
  const irParaMinimo = (data: string) =>
    setInicio(Math.min(Math.max(mesDe(data) - 1, 0), ultimoInicio));
  const corMinimo = alerta ? "var(--color-alerta)" : "var(--color-saldo)";

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        {minimo ? (
          <BotaoMinimo
            minimo={minimo}
            alerta={alerta}
            mesmoAno={minimo.data.startsWith(`${ano}-`)}
            onIr={() => irParaMinimo(minimo.data)}
          />
        ) : (
          <span />
        )}
        <div className="flex items-center gap-1">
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
          {minimo && minimoVisivel && (
            <ReferenceDot
              x={minimo.data}
              y={minimo.saldo}
              r={6}
              fill={corMinimo}
              stroke="var(--background)"
              strokeWidth={2}
              ifOverflow="extendDomain"
              label={(props: { viewBox?: unknown }) => {
                const v = props.viewBox as
                  | { x: number; y: number; width: number; height: number }
                  | undefined;
                if (!v) return null;
                // Perto do fim da janela o texto vai para a esquerda, sem cortar.
                const indice = pontos.findIndex((p) => p.dia === minimo.data);
                const noFim = indice > pontos.length * 0.6;
                const cx = v.x + v.width / 2;
                return (
                  <text
                    x={noFim ? cx + 6 : cx}
                    y={v.y + v.height + 14}
                    textAnchor={noFim ? "end" : "middle"}
                    fill={corMinimo}
                    fontSize={11}
                    fontWeight={600}
                  >
                    mín. {formatarBRL(minimo.saldo)}
                  </text>
                );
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
          <ChartLegend content={<LegendaCaixa />} />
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

/**
 * Legenda com a forma de cada série: quadrado nas barras, linha cheia no saldo e
 * tracejada no saldo previsto (as duas têm a mesma cor).
 */
function LegendaCaixa() {
  const itens: [string, string, "barra" | "linha" | "tracejada"][] = [
    ["Entradas", "var(--color-entradas)", "barra"],
    ["Saídas", "var(--color-saidas)", "barra"],
    ["Saldo", "var(--color-saldo)", "linha"],
    ["Saldo previsto", "var(--color-previsto)", "tracejada"],
  ];
  return (
    <div className="flex flex-wrap items-center justify-center gap-4 pt-3 text-xs">
      {itens.map(([nome, cor, forma]) => (
        <span key={nome} className="flex items-center gap-1.5">
          {forma === "barra" ? (
            <span className="size-2.5 rounded-[2px]" style={{ background: cor }} />
          ) : (
            <svg width="16" height="4" aria-hidden>
              <line
                x1="0"
                y1="2"
                x2="16"
                y2="2"
                stroke={cor}
                strokeWidth="2"
                strokeDasharray={forma === "tracejada" ? "4 3" : undefined}
              />
            </svg>
          )}
          {nome}
        </span>
      ))}
    </div>
  );
}

/** Resumo do caixa mínimo futuro; clicar leva o gráfico até ele. */
function BotaoMinimo({
  minimo,
  alerta,
  mesmoAno,
  onIr,
}: {
  minimo: { data: string; saldo: number };
  alerta: boolean;
  mesmoAno: boolean;
  onIr: () => void;
}) {
  const classe = cn(
    buttonVariants({ variant: "ghost", size: "sm" }),
    "h-auto min-h-7 -ml-2 max-w-full flex-wrap whitespace-normal justify-start gap-x-1.5 py-1 text-left font-normal",
    alerta &&
      "text-amber-700 hover:text-amber-800 dark:text-amber-400 dark:hover:text-amber-300",
  );
  const conteudo = (
    <>
      {alerta && <TriangleAlert />}
      <span className="text-muted-foreground">Caixa mínimo futuro</span>
      <span className="font-semibold tabular-nums">
        {formatarBRL(minimo.saldo)}
      </span>
      <span className="text-muted-foreground tabular-nums">
        em {formatarData(minimo.data)}
      </span>
    </>
  );
  const titulo = alerta
    ? `Abaixo de ${formatarBRL(LIMITE_ALERTA_CAIXA)}. Ver no gráfico`
    : "Ver no gráfico";
  return mesmoAno ? (
    <button type="button" className={classe} onClick={onIr} title={titulo}>
      {conteudo}
    </button>
  ) : (
    <Link
      href={`/?mes=${minimo.data.slice(0, 7)}`}
      className={classe}
      title={titulo}
    >
      {conteudo}
    </Link>
  );
}
