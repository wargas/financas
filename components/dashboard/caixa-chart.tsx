"use client";

import { Bar, CartesianGrid, ComposedChart, Line, ReferenceLine, XAxis, YAxis } from "recharts";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import type { ResumoMesCaixa } from "@/lib/caixa/tipos";
import { formatarCompetencia } from "@/lib/datas";
import { formatarBRL, formatarBRLCompacto } from "@/lib/format";
import { MESES } from "@/lib/planejamento/tipos";

// Mesma paleta validada dos outros gráficos: entradas = receitas (azul), saídas = despesas
// (laranja); saldo em tinta neutra, linha cheia (a tracejada é a "meta" do relatório).
const config = {
  entradas: { label: "Entradas", theme: { light: "#257de0", dark: "#338ced" } },
  saidas: { label: "Saídas", theme: { light: "#f47230", dark: "#e76624" } },
  saldo: { label: "Saldo final", theme: { light: "#3d3d3d", dark: "#c2c2c2" } },
} satisfies ChartConfig;

export function CaixaChart({ dados }: { dados: ResumoMesCaixa[] }) {
  const linhas = dados.map((d, i) => ({ ...d, nome: MESES[i] }));
  const negativo = dados.some((d) => (d.saldo ?? 0) < 0);

  return (
    <ChartContainer config={config} className="aspect-auto h-72 w-full">
      <ComposedChart data={linhas} margin={{ left: 4, right: 4, top: 8 }} barGap={2}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="nome" tickLine={false} axisLine={false} tickMargin={8} />
        <YAxis tickLine={false} axisLine={false} width={88} tickFormatter={(v: number) => formatarBRLCompacto(v)} />
        {negativo && <ReferenceLine y={0} stroke="var(--border)" strokeWidth={1.5} />}
        <ChartTooltip
          cursor={{ fillOpacity: 0.5 }}
          content={
            <ChartTooltipContent
              labelFormatter={(_, payload) => {
                const mes = (payload?.[0]?.payload as ResumoMesCaixa | undefined)?.mes;
                return mes ? formatarCompetencia(mes) : "";
              }}
              formatter={(valor, nome, item) => (
                <div className="flex w-full items-center gap-2">
                  <span className="size-2.5 shrink-0 rounded-[2px]" style={{ background: item.color }} />
                  <span className="text-muted-foreground">{config[nome as keyof typeof config]?.label}</span>
                  <span className="ml-auto font-medium tabular-nums">{formatarBRL(Number(valor))}</span>
                </div>
              )}
            />
          }
        />
        <ChartLegend content={<ChartLegendContent />} />
        <Bar dataKey="entradas" fill="var(--color-entradas)" radius={[4, 4, 0, 0]} maxBarSize={20} />
        <Bar dataKey="saidas" fill="var(--color-saidas)" radius={[4, 4, 0, 0]} maxBarSize={20} />
        <Line
          dataKey="saldo"
          type="linear"
          stroke="var(--color-saldo)"
          strokeWidth={2}
          connectNulls={false}
          dot={{ r: 4, fill: "var(--color-saldo)", stroke: "var(--background)", strokeWidth: 2 }}
          activeDot={{ r: 5 }}
          isAnimationActive={false}
        />
      </ComposedChart>
    </ChartContainer>
  );
}
