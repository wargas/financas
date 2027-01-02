"use client";

import { useRouter } from "next/navigation";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  ReferenceArea,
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
import type {
  DiaProjecao,
  FaturaProjetada,
} from "@financas/core/projecao/tipos";
import { COR_TEXTO_DESPESA, COR_TEXTO_RECEITA } from "@/lib/cores";

// Uma série só (o saldo), em tinta neutra como o saldo previsto do caixa. Âmbar
// para o limite de alerta (e o mínimo abaixo dele); laranja (saídas) nas faturas
// estimadas, que ainda não estão no caixa.
const config = {
  saldo: { label: "Saldo", theme: { light: "#3d3d3d", dark: "#c2c2c2" } },
  alerta: { label: "Alerta", theme: { light: "#d97706", dark: "#fbbf24" } },
  fatura: { label: "Fatura", theme: { light: "#f47230", dark: "#e76624" } },
} satisfies ChartConfig;

export function ProjecaoChart({
  dias,
  minimo,
  faturas,
}: {
  dias: DiaProjecao[];
  minimo: { data: string; saldo: number } | null;
  /** Faturas projetadas fora do caixa: um ponto no dia em que entram. */
  faturas: FaturaProjetada[];
}) {
  const router = useRouter();
  // Uma marca no primeiro dia de cada mês.
  const marcas = dias.map((d) => d.dia).filter((d) => d.endsWith("-01"));
  const alerta = minimo !== null && minimo.saldo < LIMITE_ALERTA_CAIXA;
  const corMinimo = alerta ? "var(--color-alerta)" : "var(--color-saldo)";
  const indiceMinimo = minimo
    ? dias.findIndex((d) => d.dia === minimo.data)
    : -1;
  const saldoDoDia = new Map(dias.map((d) => [d.dia, d.saldo]));
  const faturasDoDia = new Map<string, FaturaProjetada[]>();
  for (const f of faturas)
    faturasDoDia.set(f.data, [...(faturasDoDia.get(f.data) ?? []), f]);
  const menor = Math.min(...dias.map((d) => d.saldo), 0);

  return (
    <div className="flex flex-col gap-2">
      <ChartContainer config={config} className="aspect-auto h-72 w-full">
        <ComposedChart
          data={dias}
          margin={{ left: 4, right: 12, top: 24, bottom: 4 }}
          className="cursor-pointer"
          // Clicar num dia abre o caixa daquele mês.
          onClick={(e) => {
            const dia = (e as { activeLabel?: string } | null)?.activeLabel;
            if (dia) router.push(`/caixa?mes=${dia.slice(0, 7)}`);
          }}
        >
          <defs>
            <linearGradient id="projecao-area" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--color-saldo)" stopOpacity={0.16} />
              <stop offset="100%" stopColor="var(--color-saldo)" stopOpacity={0.02} />
            </linearGradient>
          </defs>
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
          {/* Faixa abaixo do limite: onde o caixa fica apertado. */}
          <ReferenceArea
            y1={menor}
            y2={LIMITE_ALERTA_CAIXA}
            fill="var(--color-alerta)"
            fillOpacity={alerta ? 0.1 : 0.05}
            ifOverflow="extendDomain"
          />
          <ReferenceLine
            y={LIMITE_ALERTA_CAIXA}
            stroke="var(--color-alerta)"
            strokeDasharray="4 4"
            label={{
              value: `limite ${formatarBRLCompacto(LIMITE_ALERTA_CAIXA)}`,
              position: "insideTopRight",
              fill: "var(--color-alerta)",
              fontSize: 11,
            }}
          />
          <ReferenceLine y={0} stroke="var(--border)" strokeWidth={1.5} />
          <ChartTooltip
            cursor={{ stroke: "var(--muted-foreground)", strokeDasharray: "2 3" }}
            content={({ active, payload }) => {
              const d = payload?.[0]?.payload as DiaProjecao | undefined;
              if (!active || !d) return null;
              const fs = faturasDoDia.get(d.dia) ?? [];
              return (
                <div className="grid min-w-48 gap-1 rounded-lg border bg-background px-2.5 py-1.5 text-xs shadow-xl">
                  <span className="font-medium">{nomeDia(d.dia)}</span>
                  <Linha rotulo="Saldo" valor={d.saldo} forte />
                  {d.entradas > 0 && (
                    <Linha
                      rotulo="Entradas"
                      valor={d.entradas}
                      className={COR_TEXTO_RECEITA}
                    />
                  )}
                  {d.saidas > 0 && (
                    <Linha
                      rotulo="Saídas"
                      valor={d.saidas}
                      className={COR_TEXTO_DESPESA}
                    />
                  )}
                  {fs.map((f) => (
                    <span
                      key={`${f.cartaoId}:${f.mes}`}
                      className="text-[11px] text-muted-foreground"
                    >
                      inclui a fatura {f.cartao} · {formatarCompetencia(f.mes)}{" "}
                      (estimada)
                    </span>
                  ))}
                  <span className="text-[11px] text-muted-foreground">
                    Clique para abrir o caixa do mês
                  </span>
                </div>
              );
            }}
          />
          <Area
            dataKey="saldo"
            type="stepAfter"
            stroke="var(--color-saldo)"
            strokeWidth={2}
            fill="url(#projecao-area)"
            dot={false}
            activeDot={{ r: 4 }}
            isAnimationActive={false}
          />
          {[...faturasDoDia.keys()].map((dia) =>
            saldoDoDia.has(dia) ? (
              <ReferenceDot
                key={dia}
                x={dia}
                y={saldoDoDia.get(dia)!}
                r={4}
                fill="var(--color-fatura)"
                stroke="var(--background)"
                strokeWidth={1.5}
              />
            ) : null,
          )}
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
                // Acima do ponto (embaixo fica o eixo); perto do fim, à esquerda.
                const noFim = indiceMinimo > dias.length * 0.6;
                const cx = v.x + v.width / 2;
                return (
                  <text
                    x={noFim ? cx - 10 : cx + 10}
                    y={v.y - 6}
                    textAnchor={noFim ? "end" : "start"}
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
        </ComposedChart>
      </ChartContainer>
      <div className="flex flex-wrap items-center justify-center gap-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <svg width="16" height="4" aria-hidden className="text-foreground/70">
            <line x1="0" y1="2" x2="16" y2="2" stroke="currentColor" strokeWidth="2" />
          </svg>
          Saldo previsto
        </span>
        {faturas.length > 0 && (
          <span className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-[#f47230] dark:bg-[#e76624]" />
            Fatura estimada (fora do caixa)
          </span>
        )}
        <span className="flex items-center gap-1.5">
          <svg width="16" height="4" aria-hidden className="text-amber-600 dark:text-amber-400">
            <line x1="0" y1="2" x2="16" y2="2" stroke="currentColor" strokeWidth="2" strokeDasharray="4 3" />
          </svg>
          Limite de {formatarBRL(LIMITE_ALERTA_CAIXA)}
        </span>
      </div>
    </div>
  );
}

function Linha({
  rotulo,
  valor,
  forte,
  className,
}: {
  rotulo: string;
  valor: number;
  forte?: boolean;
  className?: string;
}) {
  return (
    <div className="flex items-center gap-3">
      <span className="text-muted-foreground">{rotulo}</span>
      <span
        className={`ml-auto tabular-nums ${forte ? "font-semibold" : "font-medium"} ${className ?? ""}`}
      >
        {formatarBRL(valor)}
      </span>
    </div>
  );
}
