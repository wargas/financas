"use client";

import { X } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { Label, Pie, PieChart, Sector } from "recharts";
import type { PieSectorShapeProps } from "recharts";
import { Button } from "@/components/ui/button";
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
import type { TipoCategoria } from "@financas/core/db/schema";
import { formatarBRL, formatarBRLCompacto } from "@financas/core/format";
import { MESES } from "@financas/core/planejamento/tipos";
import type { CategoriaRelatorio } from "@financas/core/relatorio/tipos";
import { cn } from "@/lib/utils";
import { EvolucaoCategoria } from "./evolucao-categoria";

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
  { light: "#ec4647", dark: "#eb6263" },
];
// Da 9ª em diante: tons neutros alternados (não se inventa um 9º matiz). Cada uma
// segue com fatia própria, identificada pela legenda, pela dica e pelo foco.
const NEUTROS = [
  { light: "#8a8a8a", dark: "#8f8f8f" },
  { light: "#b3b3b3", dark: "#5e5e5e" },
];

const ANO = "ano";
const pct = new Intl.NumberFormat("pt-BR", {
  style: "percent",
  maximumFractionDigits: 1,
});

const encurtar = (texto: string, max: number) =>
  texto.length > max ? `${texto.slice(0, max - 1)}…` : texto;

type Fatia = {
  chave: string;
  nome: string;
  valor: number;
};

/**
 * Rosca com a divisão do realizado entre as categorias do tipo, no ano ou num
 * mês. Cada categoria tem sua fatia; as 8 maiores do ano têm cor própria.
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
  // Categoria em foco (clique na fatia ou na legenda); as demais ficam apagadas.
  const [foco, setFoco] = useState<string | null>(null);
  const alternarFoco = (chave: string) =>
    setFoco((atual) => (atual === chave ? null : chave));
  // As cores (--color-*) valem para o gráfico e para a lista ao lado.
  const idCores = `categorias-${useId().replace(/:/g, "")}`;
  const valorNo = (c: CategoriaRelatorio) =>
    periodo === ANO
      ? c.realizado.reduce((a, b) => a + b, 0)
      : c.realizado[Number(periodo)];

  // Posição fixa pelo total do ano: define a cor de cada categoria.
  const totalAno = (c: CategoriaRelatorio) =>
    c.realizado.reduce((a, b) => a + b, 0);
  const porAno = categorias
    .filter((c) => totalAno(c) > 0)
    .sort((a, b) => totalAno(b) - totalAno(a));
  const semCor = porAno.length > PALETA.length;

  // Estornos podem deixar um mês negativo: fatia só com valor positivo.
  const fatias: Fatia[] = porAno
    .map((c, i) => ({ chave: `c${i}`, nome: c.nome, valor: valorNo(c) }))
    .filter((f) => f.valor > 0)
    .sort((a, b) => b.valor - a.valor);
  const total = fatias.reduce((s, f) => s + f.valor, 0);
  // O foco segue a categoria ao trocar o período; a fatia some se ela não tiver
  // valor no mês, mas a evolução mensal continua à vista.
  const focada = fatias.find((f) => f.chave === foco) ?? null;
  const iFoco = foco ? Number(foco.slice(1)) : -1;
  const categoriaFoco = porAno[iFoco] ?? null;

  useEffect(() => {
    if (!foco) return;
    const sair = (e: KeyboardEvent) => e.key === "Escape" && setFoco(null);
    window.addEventListener("keydown", sair);
    return () => window.removeEventListener("keydown", sair);
  }, [foco]);

  const corDe = (i: number) =>
    PALETA[i] ?? NEUTROS[(i - PALETA.length) % NEUTROS.length];
  const config: ChartConfig = Object.fromEntries(
    porAno.map((c, i) => [`c${i}`, { label: c.nome, theme: corDe(i) }]),
  );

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
            {semCor &&
              ` As ${PALETA.length} maiores do ano têm cor própria; as demais, tons de cinza.`}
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
                  innerRadius="55%"
                  // Folga para a fatia em foco crescer sem sair do quadro.
                  outerRadius="94%"
                  // Fresta da cor do fundo entre as fatias.
                  stroke="var(--background)"
                  strokeWidth={2}
                  cornerRadius={4}
                  isAnimationActive={false}
                  className="cursor-pointer"
                  // O setor traz a própria fatia (payload): o índice pode apontar
                  // para os dados anteriores logo depois de trocar o período.
                  onClick={(setor) => {
                    const f = setor.payload as Fatia | undefined;
                    if (f) alternarFoco(f.chave);
                  }}
                  shape={(props: PieSectorShapeProps) => {
                    const f = props.payload as Fatia | undefined;
                    if (!f) return <g />;
                    const emFoco = focada?.chave === f.chave;
                    return (
                      <Sector
                        {...props}
                        fill={`var(--color-${f.chave})`}
                        outerRadius={
                          emFoco
                            ? Number(props.outerRadius) * 1.06
                            : props.outerRadius
                        }
                        opacity={focada && !emFoco ? 0.25 : 1}
                        className="transition-opacity outline-none"
                      />
                    );
                  }}
                >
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
                            y={cy - (focada ? 16 : 8)}
                            className="fill-muted-foreground text-xs"
                          >
                            {focada ? encurtar(focada.nome, 18) : "Total"}
                          </tspan>
                          <tspan
                            x={cx}
                            y={cy + (focada ? 4 : 12)}
                            className="fill-foreground text-base font-semibold"
                          >
                            {formatarBRLCompacto(focada?.valor ?? total)}
                          </tspan>
                          {focada && (
                            <tspan
                              x={cx}
                              y={cy + 22}
                              className="fill-muted-foreground text-xs"
                            >
                              {pct.format(focada.valor / total)} do total
                            </tspan>
                          )}
                        </text>
                      );
                    }}
                  />
                </Pie>
              </PieChart>
            </ChartContainer>
            {/* Legenda com valores: a cor nunca é a única pista da categoria. */}
            <ul className="grid gap-0.5 text-sm" aria-label="Categorias">
              {fatias.map((f) => {
                const emFoco = focada?.chave === f.chave;
                return (
                  <li key={f.chave}>
                    <button
                      type="button"
                      aria-pressed={emFoco}
                      onClick={() => alternarFoco(f.chave)}
                      className={cn(
                        "grid w-full grid-cols-[auto_minmax(0,1fr)_auto_3.5rem] items-center gap-2 rounded-md px-1.5 py-0.5 text-left transition-opacity outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50",
                        emFoco && "bg-muted font-medium",
                        focada && !emFoco && "opacity-45",
                      )}
                    >
                      <span
                        className="size-2.5 rounded-[2px]"
                        style={{ background: `var(--color-${f.chave})` }}
                        aria-hidden
                      />
                      <span className="truncate" title={f.nome}>
                        {f.nome}
                      </span>
                      <span className="tabular-nums">
                        {formatarBRL(f.valor)}
                      </span>
                      <span className="text-right text-muted-foreground tabular-nums">
                        {pct.format(f.valor / total)}
                      </span>
                    </button>
                  </li>
                );
              })}
              <li className="mt-1 grid grid-cols-[auto_minmax(0,1fr)_auto_3.5rem] items-center gap-2 border-t px-1.5 pt-2 font-medium">
                <span className="size-2.5" aria-hidden />
                <span>Total</span>
                <span className="tabular-nums">{formatarBRL(total)}</span>
                <span className="text-right text-muted-foreground tabular-nums">
                  100%
                </span>
              </li>
              <li className="flex h-7 items-center px-1.5 text-xs text-muted-foreground">
                {categoriaFoco ? (
                  <Button
                    variant="ghost"
                    size="xs"
                    className="-ml-2"
                    onClick={() => setFoco(null)}
                  >
                    <X />
                    Ver todas
                  </Button>
                ) : (
                  "Clique numa fatia ou categoria para focar."
                )}
              </li>
            </ul>
          </div>
        )}
        {categoriaFoco && (
          <EvolucaoCategoria
            nome={categoriaFoco.nome}
            cor={corDe(iFoco)}
            tipo={tipo}
            ano={ano}
            realizado={categoriaFoco.realizado}
            metas={categoriaFoco.metas}
            mesSelecionado={periodo === ANO ? null : Number(periodo)}
            onMes={(m) =>
              setPeriodo((atual) => (atual === String(m) ? ANO : String(m)))
            }
          />
        )}
      </CardContent>
    </Card>
  );
}
