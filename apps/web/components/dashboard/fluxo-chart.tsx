"use client";

import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { formatarBRL, formatarBRLCompacto } from "@financas/core/format";
import { MESES } from "@financas/core/planejamento/tipos";

// Paleta categórica validada (slots 1 e 2), com passos próprios para o modo escuro.
const config = {
  receitas: { label: "Receitas", theme: { light: "#257de0", dark: "#338ced" } },
  despesas: { label: "Despesas", theme: { light: "#f47230", dark: "#e76624" } },
} satisfies ChartConfig;

export function FluxoChart({ dados }: { dados: { mes: number; receitas: number; despesas: number }[] }) {
  const linhas = dados.map((d) => ({ ...d, nome: MESES[d.mes - 1] }));
  return (
    <ChartContainer config={config} className="aspect-auto h-72 w-full">
      <BarChart data={linhas} barGap={2} margin={{ left: 4, right: 4 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="nome" tickLine={false} axisLine={false} tickMargin={8} />
        <YAxis
          tickLine={false}
          axisLine={false}
          width={88}
          tickFormatter={(v: number) => formatarBRLCompacto(v)}
        />
        <ChartTooltip
          cursor={{ fillOpacity: 0.5 }}
          content={
            <ChartTooltipContent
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
        <Bar dataKey="receitas" fill="var(--color-receitas)" radius={[4, 4, 0, 0]} maxBarSize={18} />
        <Bar dataKey="despesas" fill="var(--color-despesas)" radius={[4, 4, 0, 0]} maxBarSize={18} />
      </BarChart>
    </ChartContainer>
  );
}
