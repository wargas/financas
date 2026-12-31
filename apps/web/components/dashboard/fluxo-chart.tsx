"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Bar, CartesianGrid, Cell, ComposedChart, Line, XAxis, YAxis } from "recharts";
import {
  ChartContainer,
  ChartLegend,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { formatarBRL, formatarBRLCompacto } from "@financas/core/format";
import { MESES } from "@financas/core/planejamento/tipos";
import { cn } from "@/lib/utils";

// Paleta categórica validada (slots 1 e 2), com passos próprios para o modo escuro:
// receitas em azul e despesas em laranja em todo o dashboard. O planejado é a
// mesma cor, em linha tracejada.
const config = {
  receitas: { label: "Receitas", theme: { light: "#257de0", dark: "#338ced" } },
  despesas: { label: "Despesas", theme: { light: "#f47230", dark: "#e76624" } },
  receitasPlanejadas: {
    label: "Receitas planejadas",
    theme: { light: "#257de0", dark: "#338ced" },
  },
  despesasPlanejadas: {
    label: "Despesas planejadas",
    theme: { light: "#f47230", dark: "#e76624" },
  },
} satisfies ChartConfig;

type Mes = { mes: number; receitas: number; despesas: number };

/** Legenda com a forma de cada série: quadrado nas barras, traço tracejado no planejado. */
function Legenda() {
  const itens: [string, string, boolean][] = [
    ["Receitas", "var(--color-receitas)", false],
    ["Despesas", "var(--color-despesas)", false],
    ["Planejado", "var(--muted-foreground)", true],
  ];
  return (
    <div className="flex flex-wrap items-center justify-center gap-4 pt-3 text-xs">
      {itens.map(([nome, cor, linha]) => (
        <span key={nome} className="flex items-center gap-1.5">
          {linha ? (
            <svg width="16" height="4" aria-hidden>
              <line x1="0" y1="2" x2="16" y2="2" stroke={cor} strokeWidth="2" strokeDasharray="4 3" />
            </svg>
          ) : (
            <span className="size-2.5 rounded-[2px]" style={{ background: cor }} />
          )}
          {nome}
        </span>
      ))}
    </div>
  );
}

export function FluxoChart({
  dados,
  planejado,
  ano,
  mes,
}: {
  dados: Mes[];
  /** Metas do planejamento somadas por mês. */
  planejado: Mes[];
  ano: number;
  /** Mês (1–12) em foco no dashboard: fica destacado. */
  mes: number;
}) {
  const router = useRouter();
  const [navegando, iniciar] = useTransition();
  const linhas = dados.map((d, i) => ({
    ...d,
    nome: MESES[d.mes - 1],
    receitasPlanejadas: planejado[i]?.receitas || null,
    despesasPlanejadas: planejado[i]?.despesas || null,
  }));
  const ir = (m: number) =>
    iniciar(() =>
      router.push(`/?mes=${ano}-${String(m).padStart(2, "0")}`, { scroll: false }),
    );
  const opacidade = (i: number) => (i + 1 === mes ? 1 : 0.35);

  return (
    <ChartContainer
      config={config}
      className={cn("aspect-auto h-72 w-full", navegando && "opacity-70")}
    >
      <ComposedChart
        data={linhas}
        barGap={2}
        margin={{ left: 4, right: 4 }}
        onClick={(e) => {
          const i = Number(e?.activeTooltipIndex);
          if (Number.isInteger(i) && i >= 0 && i < 12 && i + 1 !== mes) ir(i + 1);
        }}
        className="cursor-pointer"
      >
        <CartesianGrid vertical={false} />
        <XAxis
          dataKey="nome"
          tickLine={false}
          axisLine={false}
          tickMargin={8}
          tick={(t: { x?: number | string; y?: number | string; payload?: { value?: string; index?: number } }) => {
            const atual = t.payload?.index === mes - 1;
            return (
              <text
                x={Number(t.x)}
                y={Number(t.y) + 4}
                textAnchor="middle"
                dominantBaseline="hanging"
                fontSize={12}
                className={atual ? "fill-foreground font-semibold" : "fill-muted-foreground"}
              >
                {t.payload?.value}
              </text>
            );
          }}
        />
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
        <ChartLegend content={<Legenda />} />
        <Bar dataKey="receitas" fill="var(--color-receitas)" radius={[4, 4, 0, 0]} maxBarSize={18}>
          {linhas.map((_, i) => (
            <Cell key={i} fillOpacity={opacidade(i)} />
          ))}
        </Bar>
        <Bar dataKey="despesas" fill="var(--color-despesas)" radius={[4, 4, 0, 0]} maxBarSize={18}>
          {linhas.map((_, i) => (
            <Cell key={i} fillOpacity={opacidade(i)} />
          ))}
        </Bar>
        <Line
          dataKey="receitasPlanejadas"
          type="monotone"
          stroke="var(--color-receitasPlanejadas)"
          strokeWidth={2}
          strokeDasharray="4 3"
          dot={false}
          activeDot={{ r: 3 }}
          isAnimationActive={false}
        />
        <Line
          dataKey="despesasPlanejadas"
          type="monotone"
          stroke="var(--color-despesasPlanejadas)"
          strokeWidth={2}
          strokeDasharray="4 3"
          dot={false}
          activeDot={{ r: 3 }}
          isAnimationActive={false}
        />
      </ComposedChart>
    </ChartContainer>
  );
}
