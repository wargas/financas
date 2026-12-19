"use client";

import { useId, useState } from "react";
import { Cell, Label, Pie, PieChart } from "recharts";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  ChartContainer,
  ChartStyle,
  ChartTooltip,
  type ChartConfig,
} from "@/components/ui/chart";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { TipoCategoria } from "@/lib/db/schema";
import { formatarBRL, formatarBRLCompacto } from "@/lib/format";
import { MESES } from "@/lib/planejamento/tipos";
import type { CategoriaRelatorio } from "@/lib/relatorio/tipos";

// Paleta categórica validada, em ordem fixa. A cor segue a categoria (pela posição
// no total do ano), então não muda ao trocar o mês.
const PALETA = [
  { light: "#257de0", dark: "#338ced" },
  { light: "#f47230", dark: "#e76624" },
  { light: "#00b894", dark: "#00a888" },
  { light: "#f2a600", dark: "#d28e05" },
  { light: "#ee7fac", dark: "#e24d8b" },
  { light: "#008a17", dark: "#0aac23" },
  { light: "#6a4ce2", dark: "#9887ef" },
];
// Demais categorias juntas: tinta neutra, para não competir com as cores.
const OUTRAS = { light: "#8a8a8a", dark: "#8f8f8f" };

const ANO = "ano";
const pct = new Intl.NumberFormat("pt-BR", {
  style: "percent",
  maximumFractionDigits: 1,
});

type Fatia = {
  chave: string;
  nome: string;
  valor: number;
  categorias?: number;
};

/**
 * Rosca com a divisão do realizado entre as categorias do tipo, no ano ou num
 * mês. As 7 maiores do ano têm cor própria; o resto vira "Outras".
 */
export function CategoriasChart({
  categorias,
  tipo,
  ano,
}: {
  categorias: CategoriaRelatorio[];
  tipo: TipoCategoria;
  ano: number;
}) {
  const [periodo, setPeriodo] = useState<string>(ANO);
  // As cores (--color-*) valem para o gráfico e para a lista ao lado.
  const idCores = `categorias-${useId().replace(/:/g, "")}`;
  const valorNo = (c: CategoriaRelatorio) =>
    periodo === ANO
      ? c.realizado.reduce((a, b) => a + b, 0)
      : c.realizado[Number(periodo)];

  // Posição fixa pelo total do ano: define a cor e quem fica em "Outras".
  const totalAno = (c: CategoriaRelatorio) =>
    c.realizado.reduce((a, b) => a + b, 0);
  const porAno = categorias
    .filter((c) => totalAno(c) > 0)
    .sort((a, b) => totalAno(b) - totalAno(a));
  const destaque = porAno.slice(0, PALETA.length);
  const resto = porAno.slice(PALETA.length);

  // Estornos podem deixar um mês negativo: fatia só com valor positivo.
  const fatias: Fatia[] = destaque
    .map((c, i) => ({ chave: `c${i}`, nome: c.nome, valor: valorNo(c) }))
    .filter((f) => f.valor > 0);
  const outras = resto.map(valorNo).filter((v) => v > 0);
  if (outras.length)
    fatias.push({
      chave: "outras",
      nome:
        outras.length === 1
          ? "Outra categoria"
          : `Outras ${outras.length} categorias`,
      valor: outras.reduce((a, b) => a + b, 0),
      categorias: outras.length,
    });
  fatias.sort((a, b) => b.valor - a.valor);
  const total = fatias.reduce((s, f) => s + f.valor, 0);

  const config: ChartConfig = Object.fromEntries([
    ...destaque.map((c, i) => [`c${i}`, { label: c.nome, theme: PALETA[i] }]),
    ["outras", { label: "Outras", theme: OUTRAS }],
  ]);

  const rotulo = tipo === "despesa" ? "Gastos" : "Receitas";
  const nomePeriodo =
    periodo === ANO ? String(ano) : `${MESES[Number(periodo)]}/${ano}`;
  const itensPeriodo: Record<string, string> = {
    [ANO]: `Ano de ${ano}`,
    ...Object.fromEntries(MESES.map((m, i) => [String(i), `${m}/${ano}`])),
  };

  return (
    <Card>
      <CardHeader className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <CardTitle>
            {rotulo} por categoria · {nomePeriodo}
          </CardTitle>
          <CardDescription>
            Lançamentos com competência no período (pagos ou não).
            {resto.length > 0 &&
              ` As ${PALETA.length} maiores do ano têm cor própria; as demais estão em “Outras”.`}
          </CardDescription>
        </div>
        <Select
          items={itensPeriodo}
          value={periodo}
          onValueChange={(v) => setPeriodo(String(v ?? ANO))}
        >
          <SelectTrigger size="sm" className="w-40" aria-label="Período">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(itensPeriodo).map(([v, nome]) => (
              <SelectItem key={v} value={v}>
                {nome}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </CardHeader>
      <CardContent>
        {!fatias.length ? (
          <p className="py-10 text-center text-sm text-muted-foreground">
            Nenhum lançamento com competência em {nomePeriodo}.
          </p>
        ) : (
          <div
            data-chart={idCores}
            className="grid items-center gap-6 md:grid-cols-[minmax(0,20rem)_minmax(0,28rem)] md:justify-center md:gap-10"
          >
            <ChartStyle id={idCores} config={config} />
            <ChartContainer
              config={config}
              className="mx-auto aspect-square w-full max-w-80"
            >
              <PieChart>
                <ChartTooltip
                  content={({ active, payload }) => {
                    const f = active ? (payload?.[0]?.payload as Fatia) : null;
                    if (!f) return null;
                    return (
                      <div className="grid min-w-40 gap-1 rounded-lg border bg-background px-2.5 py-1.5 text-xs shadow-xl">
                        <div className="flex items-center gap-2">
                          <span
                            className="size-2.5 shrink-0 rounded-[2px]"
                            style={{ background: `var(--color-${f.chave})` }}
                          />
                          <span className="font-medium">{f.nome}</span>
                        </div>
                        <div className="flex justify-between gap-4 tabular-nums">
                          <span>{formatarBRL(f.valor)}</span>
                          <span className="text-muted-foreground">
                            {pct.format(f.valor / total)}
                          </span>
                        </div>
                      </div>
                    );
                  }}
                />
                <Pie
                  data={fatias}
                  dataKey="valor"
                  nameKey="nome"
                  innerRadius="58%"
                  outerRadius="100%"
                  // Fresta da cor do fundo entre as fatias.
                  stroke="var(--background)"
                  strokeWidth={2}
                  cornerRadius={4}
                  isAnimationActive={false}
                >
                  {fatias.map((f) => (
                    <Cell key={f.chave} fill={`var(--color-${f.chave})`} />
                  ))}
                  <Label
                    content={({ viewBox }) => {
                      if (!viewBox || !("cx" in viewBox)) return null;
                      const { cx, cy } = viewBox as { cx: number; cy: number };
                      return (
                        <text
                          x={cx}
                          y={cy}
                          textAnchor="middle"
                          dominantBaseline="middle"
                        >
                          <tspan
                            x={cx}
                            y={cy - 8}
                            className="fill-muted-foreground text-xs"
                          >
                            Total
                          </tspan>
                          <tspan
                            x={cx}
                            y={cy + 12}
                            className="fill-foreground text-base font-semibold"
                          >
                            {formatarBRLCompacto(total)}
                          </tspan>
                        </text>
                      );
                    }}
                  />
                </Pie>
              </PieChart>
            </ChartContainer>
            {/* Legenda com valores: a cor nunca é a única pista da categoria. */}
            <ul className="grid gap-1.5 text-sm" aria-label="Categorias">
              {fatias.map((f) => (
                <li
                  key={f.chave}
                  className="grid grid-cols-[auto_minmax(0,1fr)_auto_3.5rem] items-center gap-2"
                >
                  <span
                    className="size-2.5 rounded-[2px]"
                    style={{ background: `var(--color-${f.chave})` }}
                    aria-hidden
                  />
                  <span className="truncate" title={f.nome}>
                    {f.nome}
                  </span>
                  <span className="tabular-nums">{formatarBRL(f.valor)}</span>
                  <span className="text-right text-muted-foreground tabular-nums">
                    {pct.format(f.valor / total)}
                  </span>
                </li>
              ))}
              <li className="mt-1 grid grid-cols-[auto_minmax(0,1fr)_auto_3.5rem] items-center gap-2 border-t pt-2 font-medium">
                <span className="size-2.5" aria-hidden />
                <span>Total</span>
                <span className="tabular-nums">{formatarBRL(total)}</span>
                <span className="text-right text-muted-foreground tabular-nums">
                  100%
                </span>
              </li>
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
