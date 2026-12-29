"use client";

import { Bar, CartesianGrid, ComposedChart, Line, XAxis, YAxis } from "recharts";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import type { TipoCategoria } from "@financas/core/db/schema";
import { formatarBRL, formatarBRLCompacto } from "@financas/core/format";
import { MESES } from "@financas/core/planejamento/tipos";

// Realizado na cor da série do tipo (paleta validada); meta em tinta neutra tracejada.
const COR = {
  receita: { light: "#257de0", dark: "#338ced" },
  despesa: { light: "#f47230", dark: "#e76624" },
};

export function MetaChart({
  tipo,
  metas,
  realizado,
}: {
  tipo: TipoCategoria;
  metas: number[];
  realizado: number[];
}) {
  const config = {
    realizado: { label: tipo === "despesa" ? "Gasto" : "Recebido", theme: COR[tipo] },
    meta: { label: "Meta", theme: { light: "#3d3d3d", dark: "#c2c2c2" } },
  } satisfies ChartConfig;
  const dados = MESES.map((nome, i) => ({ nome, realizado: realizado[i], meta: metas[i] }));

  return (
    <ChartContainer config={config} className="aspect-auto h-64 w-full">
      <ComposedChart data={dados} margin={{ left: 4, right: 4, top: 8 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="nome" tickLine={false} axisLine={false} tickMargin={8} />
        <YAxis tickLine={false} axisLine={false} width={88} tickFormatter={(v: number) => formatarBRLCompacto(v)} />
        <ChartTooltip
          cursor={{ fillOpacity: 0.5 }}
          content={
            <ChartTooltipContent
              formatter={(valor, nome, item, i, payload) => {
                const linha = payload as unknown as { meta: number; realizado: number };
                return (
                  <div className="flex w-full flex-col gap-1">
                    <div className="flex items-center gap-2">
                      <span className="size-2.5 shrink-0 rounded-[2px]" style={{ background: item.color }} />
                      <span className="text-muted-foreground">{config[nome as keyof typeof config]?.label}</span>
                      <span className="ml-auto font-medium tabular-nums">{formatarBRL(Number(valor))}</span>
                    </div>
                    {nome === "meta" && linha.meta > 0 && (
                      <div className="flex items-center gap-2 border-t pt-1 text-muted-foreground">
                        Cumprimento
                        <span className="ml-auto font-medium text-foreground tabular-nums">
                          {Math.round((linha.realizado / linha.meta) * 100)}%
                        </span>
                      </div>
                    )}
                  </div>
                );
              }}
            />
          }
        />
        <ChartLegend content={<ChartLegendContent />} />
        <Bar dataKey="realizado" fill="var(--color-realizado)" radius={[4, 4, 0, 0]} maxBarSize={28} />
        <Line
          dataKey="meta"
          type="linear"
          stroke="var(--color-meta)"
          strokeWidth={2}
          strokeDasharray="5 4"
          dot={{ r: 4, fill: "var(--color-meta)", stroke: "var(--background)", strokeWidth: 2 }}
          activeDot={{ r: 5 }}
          isAnimationActive={false}
        />
      </ComposedChart>
    </ChartContainer>
  );
}
