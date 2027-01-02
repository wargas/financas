"use client";

import { useMemo } from "react";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceDot,
  ReferenceLine,
  XAxis,
  YAxis,
} from "recharts";
import {
  ChartContainer,
  ChartTooltip,
  type ChartConfig,
} from "@/components/ui/chart";
import { LIMITE_ALERTA_CAIXA } from "@financas/core/caixa/tipos";
import { nomeDia, somarDiasISO } from "@financas/core/datas";
import { formatarBRL, formatarBRLCompacto } from "@financas/core/format";
import { MESES } from "@financas/core/planejamento/tipos";
import { COR_TEXTO_DESPESA, COR_TEXTO_RECEITA } from "@/lib/cores";

// Uma série só (o saldo), em tinta neutra como no dashboard: cheia até hoje,
// tracejada no previsto. Âmbar só para o limite de alerta e o mínimo abaixo dele.
const config = {
  saldo: { label: "Saldo", theme: { light: "#3d3d3d", dark: "#c2c2c2" } },
  previsto: {
    label: "Saldo previsto",
    theme: { light: "#3d3d3d", dark: "#c2c2c2" },
  },
  alerta: { label: "Alerta", theme: { light: "#d97706", dark: "#fbbf24" } },
} satisfies ChartConfig;

/** Dia do gráfico: saldo ao fim do dia e o que entrou e saiu nele. */
export type DiaSaldo = {
  dia: string;
  saldo: number;
  entradas: number;
  saidas: number;
};

type Ponto = DiaSaldo & {
  realizado: number | null;
  previsto: number | null;
};

/** Ponto do eixo: "12 jan". */
const rotuloDia = (d: string) =>
  `${Number(d.slice(8))} ${MESES[Number(d.slice(5, 7)) - 1].slice(0, 3).toLowerCase()}`;

/**
 * Saldo dia a dia do período, do saldo inicial em diante. Dias sem movimentação
 * repetem o saldo da véspera. Clicar num dia avisa `onDia` (a tabela rola até ele).
 */
export function SaldoPeriodoChart({
  saldoInicial,
  movimentos,
  de,
  ate,
  hoje,
  onDia,
}: {
  saldoInicial: number;
  /** Na ordem das datas, com o saldo depois de cada uma e se conta nos totais. */
  movimentos: {
    data: string;
    saldo: number;
    tipo: "entrada" | "saida";
    valor: number;
    noTotal: boolean;
  }[];
  de: string;
  ate: string;
  hoje: string;
  onDia: (dia: string) => void;
}) {
  const pontos = useMemo<Ponto[]>(() => {
    if (!movimentos.length) return [];
    // Por competência pode haver datas fora do período: o eixo vai de uma ponta à outra.
    const inicio = movimentos[0].data < de ? movimentos[0].data : de;
    const ultimo = movimentos.at(-1)!.data;
    const fim = ultimo > ate ? ultimo : ate;
    const porDia = new Map<string, DiaSaldo>();
    for (const m of movimentos) {
      const d = porDia.get(m.data) ?? {
        dia: m.data,
        saldo: 0,
        entradas: 0,
        saidas: 0,
      };
      d.saldo = m.saldo;
      if (m.noTotal) {
        if (m.tipo === "entrada") d.entradas += m.valor;
        else d.saidas += m.valor;
      }
      porDia.set(m.data, d);
    }
    const lista: Ponto[] = [];
    let saldo = saldoInicial;
    // Um ano e pouco, no máximo: mais que isso o gráfico não ajuda.
    for (let dia = inicio, n = 0; dia <= fim && n < 800; dia = somarDiasISO(dia, 1), n++) {
      const d = porDia.get(dia);
      if (d) saldo = d.saldo;
      lista.push({
        dia,
        saldo,
        entradas: d?.entradas ?? 0,
        saidas: d?.saidas ?? 0,
        // Hoje entra nas duas, para a tracejada continuar a cheia.
        realizado: dia <= hoje ? saldo : null,
        previsto: dia >= hoje ? saldo : null,
      });
    }
    return lista;
  }, [movimentos, saldoInicial, de, ate, hoje]);

  if (!pontos.length) return null;

  const minimo = pontos.reduce((a, b) => (b.saldo < a.saldo ? b : a));
  const alerta = minimo.saldo < LIMITE_ALERTA_CAIXA;
  const corMinimo = alerta ? "var(--color-alerta)" : "var(--color-saldo)";
  const hojeVisivel = pontos.some((p) => p.dia === hoje);
  const temPrevisto = pontos.some((p) => p.dia > hoje);
  const indiceMinimo = pontos.indexOf(minimo);
  const minimoNoFim = indiceMinimo > pontos.length * 0.6;
  // Marcas do eixo: umas 6, espalhadas.
  const passo = Math.max(1, Math.ceil(pontos.length / 6));
  const marcas = pontos.filter((_, i) => i % passo === 0).map((p) => p.dia);

  return (
    <div className="flex flex-col gap-1">
      <ChartContainer config={config} className="aspect-auto h-48 w-full">
        <ComposedChart
          data={pontos}
          margin={{ left: 4, right: 8, top: 8, bottom: 4 }}
          onClick={(e) => {
            const dia = (e as { activeLabel?: string } | null)?.activeLabel;
            if (dia) onDia(dia);
          }}
          className="cursor-pointer"
        >
          <defs>
            <linearGradient id="caixa-saldo-area" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--color-saldo)" stopOpacity={0.18} />
              <stop offset="100%" stopColor="var(--color-saldo)" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} />
          <XAxis
            dataKey="dia"
            ticks={marcas}
            tickLine={false}
            axisLine={false}
            tickMargin={8}
            tickFormatter={rotuloDia}
          />
          <YAxis
            tickLine={false}
            axisLine={false}
            width={80}
            tickFormatter={(v: number) => formatarBRLCompacto(v)}
          />
          <ReferenceLine y={0} stroke="var(--border)" strokeWidth={1.5} />
          {alerta && (
            <ReferenceLine
              y={LIMITE_ALERTA_CAIXA}
              stroke="var(--color-alerta)"
              strokeDasharray="4 4"
              label={{
                value: `limite ${formatarBRLCompacto(LIMITE_ALERTA_CAIXA)}`,
                position: "insideTopRight",
                fill: "var(--color-alerta)",
                fontSize: 11,
              }}
            />
          )}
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
            cursor={{ stroke: "var(--muted-foreground)", strokeDasharray: "2 3" }}
            content={<DicaDia hoje={hoje} />}
          />
          <Area
            dataKey="realizado"
            type="stepAfter"
            stroke="var(--color-saldo)"
            strokeWidth={2}
            fill="url(#caixa-saldo-area)"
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
          <ReferenceDot
            x={minimo.dia}
            y={minimo.saldo}
            r={5}
            fill={corMinimo}
            stroke="var(--background)"
            strokeWidth={2}
            ifOverflow="extendDomain"
            label={(props: { viewBox?: unknown }) => {
              const v = props.viewBox as
                | { x: number; y: number; width: number; height: number }
                | undefined;
              if (!v) return null;
              const cx = v.x + v.width / 2;
              return (
                <text
                  x={minimoNoFim ? cx + 6 : cx}
                  y={v.y + v.height + 14}
                  textAnchor={minimoNoFim ? "end" : "middle"}
                  fill={corMinimo}
                  fontSize={11}
                  fontWeight={600}
                >
                  mín. {formatarBRL(minimo.saldo)}
                </text>
              );
            }}
          />
        </ComposedChart>
      </ChartContainer>
      <div className="flex flex-wrap items-center justify-center gap-4 text-xs text-muted-foreground [--cor-saldo:#3d3d3d] dark:[--cor-saldo:#c2c2c2]">
        <span className="flex items-center gap-1.5">
          <Traco /> Saldo
        </span>
        {temPrevisto && (
          <span className="flex items-center gap-1.5">
            <Traco tracejado /> Previsto
          </span>
        )}
        <span className="flex items-center gap-1.5">
          <span
            className={
              alerta
                ? "size-2.5 rounded-full bg-[#d97706] dark:bg-[#fbbf24]"
                : "size-2.5 rounded-full bg-(--cor-saldo)"
            }
          />
          Menor saldo do período
        </span>
      </div>
    </div>
  );
}

function Traco({ tracejado = false }: { tracejado?: boolean }) {
  return (
    <svg width="16" height="4" aria-hidden>
      <line
        x1="0"
        y1="2"
        x2="16"
        y2="2"
        stroke="var(--cor-saldo)"
        strokeWidth="2"
        strokeDasharray={tracejado ? "4 3" : undefined}
      />
    </svg>
  );
}

/** Dica do dia: saldo ao fim dele e o que entrou e saiu. */
function DicaDia({
  active,
  payload,
  hoje,
}: {
  active?: boolean;
  payload?: { payload: Ponto }[];
  hoje: string;
}) {
  const p = payload?.[0]?.payload;
  if (!active || !p) return null;
  return (
    <div className="grid min-w-44 gap-1 rounded-lg border bg-background px-2.5 py-1.5 text-xs shadow-xl">
      <p className="font-medium">
        {nomeDia(p.dia)}
        {p.dia > hoje && (
          <span className="ml-1 font-normal text-muted-foreground">
            (previsto)
          </span>
        )}
      </p>
      <p className="flex justify-between gap-3">
        <span className="text-muted-foreground">Saldo</span>
        <span className="font-medium tabular-nums">{formatarBRL(p.saldo)}</span>
      </p>
      {p.entradas > 0 && (
        <p className="flex justify-between gap-3">
          <span className="text-muted-foreground">Entradas</span>
          <span className={`tabular-nums ${COR_TEXTO_RECEITA}`}>
            + {formatarBRL(p.entradas)}
          </span>
        </p>
      )}
      {p.saidas > 0 && (
        <p className="flex justify-between gap-3">
          <span className="text-muted-foreground">Saídas</span>
          <span className={`tabular-nums ${COR_TEXTO_DESPESA}`}>
            − {formatarBRL(p.saidas)}
          </span>
        </p>
      )}
      <p className="text-[11px] text-muted-foreground">Clique para ir ao dia</p>
    </div>
  );
}
