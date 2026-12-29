"use client";

import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";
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
import { cn } from "@/lib/utils";

// Paleta categórica validada (ordem fixa; a cor segue a série, não a posição no ranking).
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

export type SerieMensal = {
  id: string;
  nome: string;
  /** Valor em cada mês (jan…dez); null = sem valor (fica em branco). */
  valores: (number | null)[];
};

export const somarValores = (valores: (number | null)[]) =>
  valores.some((v) => v != null)
    ? valores.reduce<number>((s, v) => s + (v ?? 0), 0)
    : null;

/** Mais séries que cores: as últimas viram uma só ("Outros …"). */
function dobrar(
  series: SerieMensal[],
  rotuloOutros: (n: number) => string,
): SerieMensal[] {
  if (series.length <= PALETA.length) return series;
  const resto = series.slice(PALETA.length - 1);
  return [
    ...series.slice(0, PALETA.length - 1),
    {
      id: "outros",
      nome: rotuloOutros(resto.length),
      valores: MESES.map((_, i) =>
        somarValores(resto.map((s) => s.valores[i])),
      ),
    },
  ];
}

/**
 * Valores por mês em linhas. "total": uma linha com a soma das séries;
 * "series": uma linha por série (escala própria, sem o total achatando as linhas).
 */
export function LinhasPorMes({
  series: todas,
  modo,
  rotuloTotal = "Total",
  rotuloOutros,
}: {
  series: SerieMensal[];
  modo: "total" | "series";
  rotuloTotal?: string;
  rotuloOutros: (n: number) => string;
}) {
  const series: SerieMensal[] =
    modo === "total"
      ? [
          {
            id: "total",
            nome: rotuloTotal,
            valores: MESES.map((_, m) =>
              somarValores(todas.map((s) => s.valores[m])),
            ),
          },
        ]
      : dobrar(todas, rotuloOutros);
  // Chaves próprias: ids externos podem ter caracteres que não servem em variável CSS.
  const chave = (i: number) => `c${i}`;
  const config: ChartConfig = Object.fromEntries(
    series.map((s, i) => [
      chave(i),
      { label: s.nome, theme: modo === "total" ? TOTAL : PALETA[i] },
    ]),
  );
  // Sem valor no período, a série sai do gráfico e da legenda (depois das cores,
  // para cada série manter a sua).
  const visiveis = series
    .map((s, i) => ({ s, i }))
    .filter(({ s }) => s.valores.some((v) => v != null));
  const dados = MESES.map((nome, m) => ({
    nome,
    ...Object.fromEntries(series.map((s, i) => [chave(i), s.valores[m]])),
  }));
  const varios = visiveis.length > 1;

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
        {visiveis.map(({ s, i }) => (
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

/** Grupo de botões (um só marcado) para escolher a visão do gráfico. */
export function SeletorVisao<T extends string>({
  valor,
  opcoes,
  onChange,
}: {
  valor: T;
  opcoes: readonly (readonly [T, string])[];
  onChange: (v: T) => void;
}) {
  return (
    <div
      className="inline-flex rounded-lg bg-muted p-0.5"
      role="radiogroup"
      aria-label="Exibir"
    >
      {opcoes.map(([v, nome]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={valor === v}
          onClick={() => onChange(v)}
          className={cn(
            "rounded-md px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors",
            valor === v && "bg-background text-foreground shadow-sm",
          )}
        >
          {nome}
        </button>
      ))}
    </div>
  );
}
