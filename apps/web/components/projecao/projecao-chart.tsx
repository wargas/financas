"use client";

import {
  CartesianGrid,
  Line,
  LineChart,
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
import { formatarCompetencia, nomeDia } from "@financas/core/datas";
import { formatarBRL, formatarBRLCompacto } from "@financas/core/format";
import type { DiaProjecao } from "@financas/core/projecao/tipos";

// Uma série só (o saldo), em tinta neutra como o saldo previsto do caixa; o ponto
// do menor saldo fica âmbar quando passa abaixo do limite de alerta.
const config = {
  saldo: { label: "Saldo", theme: { light: "#3d3d3d", dark: "#c2c2c2" } },
  alerta: { label: "Alerta", theme: { light: "#d97706", dark: "#fbbf24" } },
} satisfies ChartConfig;

export function ProjecaoChart({
  dias,
  minimo,
}: {
  dias: DiaProjecao[];
  minimo: { data: string; saldo: number } | null;
}) {
  // Uma marca no primeiro dia de cada mês.
  const marcas = dias.map((d) => d.dia).filter((d) => d.endsWith("-01"));
  const alerta = minimo !== null && minimo.saldo < LIMITE_ALERTA_CAIXA;
  const corMinimo = alerta ? "var(--color-alerta)" : "var(--color-saldo)";
  const indiceMinimo = minimo
    ? dias.findIndex((d) => d.dia === minimo.data)
    : -1;

  return (
    <ChartContainer config={config} className="aspect-auto h-72 w-full">
      <LineChart
        data={dias}
        margin={{ left: 4, right: 12, top: 12, bottom: 4 }}
      >
        <CartesianGrid vertical={false} />
        <XAxis
          dataKey="dia"
          ticks={marcas}
          tickLine={false}
          axisLine={false}
          tickMargin={8}
          minTickGap={12}
          tickFormatter={(d: string) => formatarCompetencia(d.slice(0, 7))}
        />
        <YAxis
          tickLine={false}
          axisLine={false}
          width={88}
          tickFormatter={(v: number) => formatarBRLCompacto(v)}
        />
        <ReferenceLine y={0} stroke="var(--border)" strokeWidth={1.5} />
        <ChartTooltip
          cursor={{ stroke: "var(--muted-foreground)", strokeDasharray: "2 3" }}
          content={({ active, payload }) => {
            const d = payload?.[0]?.payload as DiaProjecao | undefined;
            if (!active || !d) return null;
            return (
              <div className="grid min-w-40 gap-1 rounded-lg border bg-background px-2.5 py-1.5 text-xs shadow-xl">
                <span className="font-medium">{nomeDia(d.dia)}</span>
                <Linha rotulo="Saldo" valor={d.saldo} forte />
                {d.entradas > 0 && (
                  <Linha rotulo="Entradas" valor={d.entradas} />
                )}
                {d.saidas > 0 && <Linha rotulo="Saídas" valor={d.saidas} />}
              </div>
            );
          }}
        />
        <Line
          dataKey="saldo"
          type="stepAfter"
          stroke="var(--color-saldo)"
          strokeWidth={2}
          dot={false}
          activeDot={{ r: 4 }}
          isAnimationActive={false}
        />
        {minimo && indiceMinimo >= 0 && (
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
              // Perto do fim o texto vai para a esquerda, sem cortar.
              const noFim = indiceMinimo > dias.length * 0.6;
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
      </LineChart>
    </ChartContainer>
  );
}

function Linha({
  rotulo,
  valor,
  forte,
}: {
  rotulo: string;
  valor: number;
  forte?: boolean;
}) {
  return (
    <div className="flex items-center gap-3">
      <span className="text-muted-foreground">{rotulo}</span>
      <span
        className={`ml-auto tabular-nums ${forte ? "font-semibold" : "font-medium"}`}
      >
        {formatarBRL(valor)}
      </span>
    </div>
  );
}
