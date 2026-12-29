"use client";

import { Bar, BarChart, LabelList, XAxis, YAxis } from "recharts";
import {
  ChartContainer,
  ChartTooltip,
  type ChartConfig,
} from "@/components/ui/chart";
import type { MetaCategoria } from "@financas/core/dashboard/queries";
import { formatarBRL, formatarBRLCompacto } from "@financas/core/format";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";

const pct = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });

/** Situação de lançado x meta: despesa estoura acima de 100%; receita atinge em 100%. */
function situacao(tipo: MetaCategoria["tipo"], lancado: number, meta: number) {
  const fracao = meta > 0 ? lancado / meta : null;
  return {
    fracao,
    estourou: tipo === "despesa" && meta > 0 && lancado > meta,
    atingiu: tipo === "receita" && meta > 0 && lancado >= meta,
  };
}

function Barra({
  fracao,
  estourou,
  atingiu,
  rotulo,
  className,
}: {
  fracao: number | null;
  estourou: boolean;
  atingiu: boolean;
  rotulo: string;
  className?: string;
}) {
  // Sem meta: barra cheia em tom neutro se houve lançamento (nada a comparar).
  const largura = fracao === null ? 0 : Math.min(fracao, 1) * 100;
  return (
    <div
      role="progressbar"
      aria-label={rotulo}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={fracao === null ? undefined : Math.round(fracao * 100)}
      className={cn("h-2 overflow-hidden rounded-full bg-muted", className)}
    >
      <div
        className={cn(
          "h-full rounded-full",
          estourou
            ? "bg-destructive"
            : atingiu
              ? "bg-emerald-500"
              : "bg-primary",
        )}
        style={{ width: `${largura}%` }}
      />
    </div>
  );
}

function Percentual({
  fracao,
  estourou,
  atingiu,
}: {
  fracao: number | null;
  estourou: boolean;
  atingiu: boolean;
}) {
  if (fracao === null) return null;
  return (
    <span
      className={cn(
        "font-medium tabular-nums",
        estourou
          ? "text-destructive"
          : atingiu
            ? "text-emerald-700 dark:text-emerald-400"
            : "text-foreground",
      )}
    >
      {pct.format(fracao * 100)}%
    </span>
  );
}

/** Total do tipo no mês: soma do lançado x soma das metas, com o percentual. */
function Resumo({
  tipo,
  categorias,
}: {
  tipo: MetaCategoria["tipo"];
  categorias: MetaCategoria[];
}) {
  const lancado = categorias.reduce((s, c) => s + c.lancado, 0);
  const meta = categorias.reduce((s, c) => s + c.meta, 0);
  const s = situacao(tipo, lancado, meta);
  const titulo = tipo === "despesa" ? "Despesas" : "Receitas";
  return (
    <div className="grid gap-1.5 rounded-xl border p-3">
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="font-medium">{titulo}</span>
        <Percentual {...s} />
      </div>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-lg font-semibold tabular-nums">
          {formatarBRL(lancado)}
        </span>
        <span className="text-xs text-muted-foreground tabular-nums">
          {meta > 0 ? `de ${formatarBRL(meta)}` : "sem meta"}
        </span>
      </div>
      <Barra {...s} rotulo={`${titulo} do mês em relação à meta`} />
      {meta > 0 && (
        <span
          className={cn(
            "text-xs",
            s.estourou
              ? "text-destructive"
              : s.atingiu
                ? "text-emerald-700 dark:text-emerald-400"
                : "text-muted-foreground",
          )}
        >
          {tipo === "despesa"
            ? s.estourou
              ? `${formatarBRL(lancado - meta)} acima da meta`
              : `${formatarBRL(meta - lancado)} disponível`
            : s.atingiu
              ? lancado > meta
                ? `${formatarBRL(lancado - meta)} acima da meta`
                : "Meta atingida"
              : `faltam ${formatarBRL(meta - lancado)}`}
        </span>
      )}
    </div>
  );
}

// Mesma paleta dos outros gráficos: despesas em laranja, receitas em azul. A meta
// é o trilho cinza, com um traço no fim; o lançado passa do traço quando estoura.
const config = {
  despesa: { label: "Lançado", theme: { light: "#f47230", dark: "#e76624" } },
  receita: { label: "Lançado", theme: { light: "#257de0", dark: "#338ced" } },
  meta: { label: "Meta", theme: { light: "#3d3d3d", dark: "#c2c2c2" } },
} satisfies ChartConfig;

const ALTURA_BARRA = 14;
const ALTURA_LINHA = 34;

type Linha = MetaCategoria &
  ReturnType<typeof situacao> & {
    /** O maior entre lançado e meta: onde a linha termina (para o rótulo). */
    fim: number;
  };

/** Nomes longos cortados no eixo (o completo fica no tooltip). */
const encurtar = (nome: string, max: number) =>
  nome.length > max ? `${nome.slice(0, max - 1)}…` : nome;

/** Categorias de um tipo em barras horizontais: lançado sobre o trilho da meta. */
function GraficoMetas({ categorias }: { categorias: MetaCategoria[] }) {
  const celular = useIsMobile();
  const linhas: Linha[] = categorias.map((c) => ({
    ...c,
    ...situacao(c.tipo, c.lancado, c.meta),
    fim: Math.max(c.lancado, c.meta),
  }));
  const cor = `var(--color-${categorias[0].tipo})`;
  const larguraNome = celular ? 96 : 168;

  // Outros dados (outro mês ou ano): recria o gráfico, sem restos do anterior.
  const chave = linhas.map((l) => `${l.id}:${l.lancado}:${l.meta}`).join("|");

  return (
    <ChartContainer
      key={chave}
      config={config}
      className="aspect-auto w-full"
      style={{ height: linhas.length * ALTURA_LINHA + 8 }}
    >
      <BarChart
        data={linhas}
        layout="vertical"
        margin={{ left: 0, right: celular ? 44 : 120, top: 0, bottom: 0 }}
        barSize={ALTURA_BARRA}
        // As barras de cada categoria ficam sobrepostas.
        barGap={-ALTURA_BARRA}
        accessibilityLayer
      >
        <XAxis type="number" hide domain={[0, "dataMax"]} />
        <YAxis
          type="category"
          dataKey="nome"
          width={larguraNome}
          tickLine={false}
          axisLine={false}
          interval={0}
          // Texto numa linha só (o padrão quebra nomes longos), cortado com "…".
          tick={(t: {
            x?: number | string;
            y?: number | string;
            payload?: { value?: string };
          }) => {
            const nome = t.payload?.value ?? "";
            return (
              <text
                x={Number(t.x) - 6}
                y={Number(t.y)}
                textAnchor="end"
                dominantBaseline="central"
                fontSize={12}
                className="fill-muted-foreground"
              >
                <title>{nome}</title>
                {encurtar(nome, celular ? 11 : 19)}
              </text>
            );
          }}
        />
        <ChartTooltip
          cursor={{ fill: "var(--muted)", fillOpacity: 0.5 }}
          content={<DicaMeta />}
        />
        {/* Trilho da meta (atrás). */}
        <Bar
          dataKey="meta"
          fill="var(--muted)"
          radius={4}
          isAnimationActive={false}
        />
        <Bar
          dataKey="lancado"
          fill={cor}
          radius={4}
          isAnimationActive={false}
        />
        {/* Invisível, até o fim da linha (lançado ou meta): só posiciona o rótulo. */}
        <Bar dataKey="fim" fill="transparent" isAnimationActive={false}>
          <LabelList
            dataKey="fim"
            content={(props) => (
              <RotuloMeta {...props} linhas={linhas} celular={celular} />
            )}
          />
        </Bar>
        {/* Traço no fim da meta (na frente, para ver quando o lançado passa). */}
        <Bar
          dataKey="meta"
          isAnimationActive={false}
          shape={(props: {
            x?: number;
            y?: number;
            width?: number;
            height?: number;
          }) => {
            const { x = 0, y = 0, width = 0, height = 0 } = props;
            if (width <= 0) return <g />;
            return (
              <rect
                x={x + width - 1}
                y={y - 3}
                width={2}
                height={height + 6}
                rx={1}
                fill="var(--color-meta)"
              />
            );
          }}
        />
      </BarChart>
    </ChartContainer>
  );
}

/** Texto à direita da barra: valor lançado e percentual da meta. */
function RotuloMeta(props: {
  index?: number;
  y?: number | string;
  height?: number | string;
  linhas: Linha[];
  celular: boolean;
  viewBox?: unknown;
}) {
  const { index, linhas, celular } = props;
  if (index === undefined) return null;
  // Ao trocar de mês o Recharts ainda pode pedir um índice dos dados antigos.
  const l = linhas[index];
  const caixa = props.viewBox as
    { x: number; y: number; width: number; height: number } | undefined;
  if (!l || !caixa) return null;
  const x = caixa.x + caixa.width + 6;
  const pctTexto =
    l.fracao === null ? "sem meta" : `${pct.format(l.fracao * 100)}%`;
  const texto = celular
    ? pctTexto
    : `${formatarBRLCompacto(l.lancado)} · ${pctTexto}`;
  return (
    <text
      x={x}
      y={caixa.y + caixa.height / 2}
      dominantBaseline="central"
      fontSize={12}
      className={cn(
        "tabular-nums",
        l.estourou
          ? "fill-destructive font-semibold"
          : l.atingiu
            ? "fill-emerald-700 font-semibold dark:fill-emerald-400"
            : "fill-muted-foreground",
      )}
    >
      {texto}
    </text>
  );
}

/** Tooltip de uma categoria: lançado, meta e quanto falta ou passou. */
function DicaMeta({
  active,
  payload,
}: {
  active?: boolean;
  payload?: { payload?: Linha }[];
}) {
  const l = payload?.[0]?.payload;
  if (!active || !l) return null;
  return (
    <div className="grid min-w-44 gap-1 rounded-lg border bg-background px-2.5 py-1.5 text-xs shadow-xl">
      <span className="font-medium">{l.nome}</span>
      <span className="flex justify-between gap-4">
        <span className="text-muted-foreground">Lançado</span>
        <span className="font-medium tabular-nums">
          {formatarBRL(l.lancado)}
        </span>
      </span>
      <span className="flex justify-between gap-4">
        <span className="text-muted-foreground">Meta</span>
        <span className="font-medium tabular-nums">
          {l.meta > 0 ? formatarBRL(l.meta) : "sem meta"}
        </span>
      </span>
      {l.meta > 0 && (
        <span
          className={cn(
            l.estourou
              ? "text-destructive"
              : l.atingiu
                ? "text-emerald-700 dark:text-emerald-400"
                : "text-muted-foreground",
          )}
        >
          {l.tipo === "despesa"
            ? l.estourou
              ? `${formatarBRL(l.lancado - l.meta)} acima da meta`
              : `${formatarBRL(l.meta - l.lancado)} disponível`
            : l.atingiu
              ? l.lancado > l.meta
                ? `${formatarBRL(l.lancado - l.meta)} acima da meta`
                : "Meta atingida"
              : `faltam ${formatarBRL(l.meta - l.lancado)}`}
        </span>
      )}
    </div>
  );
}

/** Conteúdo do card de metas do mês: resumo por tipo e cada categoria. */
export function MetasMes({ categorias }: { categorias: MetaCategoria[] }) {
  if (!categorias.length)
    return (
      <p className="text-sm text-muted-foreground">
        Sem lançamentos ou metas neste mês.
      </p>
    );
  const despesas = categorias.filter((c) => c.tipo === "despesa");
  const receitas = categorias.filter((c) => c.tipo === "receita");
  return (
    <div className="grid gap-6">
      <div className="grid gap-3 sm:grid-cols-2">
        <Resumo tipo="despesa" categorias={despesas} />
        <Resumo tipo="receita" categorias={receitas} />
      </div>
      {(
        [
          ["Despesas", despesas],
          ["Receitas", receitas],
        ] as const
      ).map(
        ([titulo, lista]) =>
          lista.length > 0 && (
            <section key={titulo} className="grid gap-3">
              <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                {titulo}
              </h3>
              <GraficoMetas categorias={lista} />
            </section>
          ),
      )}
    </div>
  );
}
