"use client";

import { useId } from "react";
import { Pie, PieChart, Sector } from "recharts";
import type { PieSectorShapeProps } from "recharts";
import {
  ChartContainer,
  ChartStyle,
  ChartTooltip,
  type ChartConfig,
} from "@/components/ui/chart";
import { formatarCompetencia } from "@financas/core/datas";
import type { OrigemNaFatura } from "@financas/core/faturas/compras";
import { formatarBRL } from "@financas/core/format";

// Os meses têm ordem: uma cor só (o azul da paleta), do mais forte (o mês mais
// recente) ao mais claro (os mais antigos), como uma escala sequencial.
const config = {
  origem: {
    label: "Mês da compra",
    theme: { light: "#257de0", dark: "#338ced" },
  },
} satisfies ChartConfig;
const OPACIDADES = [1, 0.78, 0.6, 0.45, 0.33, 0.22];

const pct = new Intl.NumberFormat("pt-BR", {
  style: "percent",
  maximumFractionDigits: 0,
});

const rotulo = (o: OrigemNaFatura) =>
  o.mes ? formatarCompetencia(o.mes) : "Antes";

type Fatia = OrigemNaFatura & { nome: string; opacidade: number };

/** Pizza da fatura pelo mês em que cada compra foi feita, com a legenda ao lado. */
export function OrigemPizza({ origens }: { origens: OrigemNaFatura[] }) {
  // A legenda fica fora do gráfico: as cores valem para o bloco todo.
  const idCores = `origem-${useId().replace(/:/g, "")}`;
  const fatias: Fatia[] = origens.map((o, i) => ({
    ...o,
    nome: rotulo(o),
    opacidade: OPACIDADES[Math.min(i, OPACIDADES.length - 1)],
  }));
  // Estornos podem deixar um mês negativo: a pizza só desenha os positivos.
  const desenhadas = fatias.filter((f) => f.valor > 0);
  const total = desenhadas.reduce((s, f) => s + f.valor, 0);
  if (!desenhadas.length) return null;

  return (
    <div data-chart={idCores} className="flex items-center gap-3">
      <ChartStyle id={idCores} config={config} />
      <ChartContainer
        config={config}
        className="relative z-10 aspect-square w-20 shrink-0 sm:w-24"
      >
        <PieChart>
          <ChartTooltip
            content={({ active, payload }) => {
              const f = active ? (payload?.[0]?.payload as Fatia) : null;
              if (!f) return null;
              return (
                <div className="grid min-w-52 gap-1 rounded-lg border bg-background px-2.5 py-1.5 text-xs font-normal shadow-xl">
                  <div className="flex justify-between gap-3">
                    <span className="font-medium whitespace-nowrap">
                      {f.mes ? `Compras de ${f.nome}` : "Compras mais antigas"}
                    </span>
                    <span className="text-muted-foreground tabular-nums">
                      {pct.format(f.valor / total)}
                    </span>
                  </div>
                  <Linha rotulo="Total" valor={f.valor} />
                  <Linha rotulo="À vista" valor={f.aVista} />
                  <Linha rotulo="Parceladas" valor={f.parcelado} />
                  <span className="text-muted-foreground">
                    {f.compras} {f.compras === 1 ? "compra" : "compras"}
                  </span>
                </div>
              );
            }}
          />
          <Pie
            data={desenhadas}
            dataKey="valor"
            nameKey="nome"
            outerRadius="96%"
            // Fresta da cor do fundo entre as fatias.
            stroke="var(--background)"
            strokeWidth={2}
            isAnimationActive={false}
            startAngle={90}
            endAngle={-270}
            // Cada fatia com a opacidade do seu mês.
            shape={(props: PieSectorShapeProps) => (
              <Sector
                {...props}
                fill="var(--color-origem)"
                fillOpacity={(props.payload as Fatia | undefined)?.opacidade}
                className="outline-none"
              />
            )}
          />
        </PieChart>
      </ChartContainer>
      {/* Legenda com valores: a cor nunca é a única pista do mês. */}
      <ul
        className="grid min-w-0 flex-1 gap-0.5 text-xs"
        aria-label="Por mês da compra"
      >
        {fatias.map((f) => (
          <li key={f.nome} className="flex items-baseline gap-1.5">
            <span
              className="size-2 shrink-0 rounded-[2px] bg-[var(--color-origem)]"
              style={{ opacity: f.opacidade }}
              aria-hidden
            />
            <span className="truncate text-muted-foreground">{f.nome}</span>
            <span className="ml-auto font-medium tabular-nums">
              {formatarBRL(f.valor)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Linha({ rotulo, valor }: { rotulo: string; valor: number }) {
  return (
    <div className="flex justify-between gap-3 tabular-nums">
      <span className="text-muted-foreground">{rotulo}</span>
      <span>{formatarBRL(valor)}</span>
    </div>
  );
}
