"use client";

import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  XAxis,
  YAxis,
} from "recharts";
import {
  ChartContainer,
  ChartTooltip,
  type ChartConfig,
} from "@/components/ui/chart";
import type { TipoCategoria } from "@financas/core/db/schema";
import { useIsMobile } from "@/hooks/use-mobile";
import { formatarBRL, formatarBRLCompacto } from "@financas/core/format";
import { MESES } from "@financas/core/planejamento/tipos";

type Ponto = { mes: string; i: number; realizado: number; meta: number | null };

/**
 * Barras mês a mês da categoria em foco, na cor dela, com a meta tracejada
 * (quando houver). Clicar numa barra escolhe aquele mês no gráfico de rosca.
 */
export function EvolucaoCategoria({
  nome,
  cor,
  tipo,
  ano,
  realizado,
  metas,
  mesSelecionado,
  onMes,
}: {
  nome: string;
  cor: { light: string; dark: string };
  tipo: TipoCategoria;
  ano: number;
  realizado: number[];
  metas: number[];
  mesSelecionado: number | null;
  onMes: (mes: number) => void;
}) {
  const celular = useIsMobile();
  const temMeta = metas.some((m) => m > 0);
  const dados: Ponto[] = MESES.map((mes, i) => ({
    mes,
    i,
    realizado: realizado[i] ?? 0,
    meta: temMeta ? (metas[i] ?? 0) : null,
  }));
  const totalAno = dados.reduce((s, p) => s + p.realizado, 0);
  const comValor = dados.filter((p) => p.realizado !== 0);
  const media = comValor.length ? totalAno / comValor.length : 0;
  const maior = comValor.reduce<Ponto | null>(
    (m, p) => (!m || p.realizado > m.realizado ? p : m),
    null,
  );

  const config: ChartConfig = {
    realizado: {
      label: tipo === "despesa" ? "Gasto" : "Recebido",
      theme: cor,
    },
    meta: { label: "Meta", color: "var(--muted-foreground)" },
  };

  const resumo = [
    { rotulo: `Total ${ano}`, valor: formatarBRL(totalAno) },
    {
      rotulo: `Média (${comValor.length} ${comValor.length === 1 ? "mês" : "meses"})`,
      valor: formatarBRL(media),
    },
    {
      rotulo: "Maior mês",
      valor: maior ? `${formatarBRL(maior.realizado)} · ${maior.mes}` : "—",
    },
  ];

  return (
    <section
      aria-label={`Evolução mensal de ${nome}`}
      className="mt-6 grid gap-4 border-t pt-5"
    >
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="grid gap-0.5">
          <h3 className="text-sm font-medium">Evolução mensal · {nome}</h3>
          <p className="text-xs text-muted-foreground">
            Clique numa barra para ver o mês na rosca.
            {temMeta && " A linha tracejada é a meta."}
          </p>
        </div>
        <dl className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          {resumo.map((r) => (
            <div key={r.rotulo} className="grid">
              <dt className="text-xs text-muted-foreground">{r.rotulo}</dt>
              <dd className="font-medium tabular-nums">{r.valor}</dd>
            </div>
          ))}
        </dl>
      </div>
      <ChartContainer config={config} className="aspect-auto h-52 w-full">
        <ComposedChart
          data={dados}
          margin={{ left: 4, right: 12, top: 8 }}
          barCategoryGap="22%"
        >
          <CartesianGrid vertical={false} />
          <XAxis
            dataKey="mes"
            tickLine={false}
            axisLine={false}
            tickMargin={8}
            // No celular, um mês sim, outro não, para os rótulos caberem.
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
              const p = active ? (payload?.[0]?.payload as Ponto) : null;
              if (!p) return null;
              return (
                <div className="grid min-w-36 gap-1 rounded-lg border bg-background px-2.5 py-1.5 text-xs shadow-xl">
                  <span className="font-medium">
                    {MESES[p.i]}/{ano}
                  </span>
                  <div className="flex justify-between gap-4 tabular-nums">
                    <span className="text-muted-foreground">
                      {config.realizado.label}
                    </span>
                    <span>{formatarBRL(p.realizado)}</span>
                  </div>
                  {p.meta !== null && (
                    <div className="flex justify-between gap-4 tabular-nums">
                      <span className="text-muted-foreground">Meta</span>
                      <span>{p.meta ? formatarBRL(p.meta) : "—"}</span>
                    </div>
                  )}
                </div>
              );
            }}
          />
          <Bar
            dataKey="realizado"
            radius={[4, 4, 0, 0]}
            maxBarSize={40}
            isAnimationActive={false}
            className="cursor-pointer"
            onClick={(d) => {
              const p = d.payload as Ponto | undefined;
              if (p) onMes(p.i);
            }}
          >
            {dados.map((p) => (
              <Cell
                key={p.i}
                fill="var(--color-realizado)"
                opacity={
                  mesSelecionado === null || mesSelecionado === p.i ? 1 : 0.35
                }
              />
            ))}
          </Bar>
          {temMeta && (
            <Line
              dataKey="meta"
              type="linear"
              stroke="var(--color-meta)"
              strokeWidth={2}
              strokeDasharray="4 4"
              dot={{ r: 3, fill: "var(--color-meta)", strokeWidth: 0 }}
              activeDot={false}
              isAnimationActive={false}
            />
          )}
        </ComposedChart>
      </ChartContainer>
    </section>
  );
}
