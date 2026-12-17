import { AlertTriangle, CircleCheck } from "lucide-react";
import type { MetaCategoria } from "@/lib/dashboard/queries";
import { formatarBRL } from "@/lib/format";
import { cn } from "@/lib/utils";

const pct = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });

/** Situação de lançado x meta: despesa estoura acima de 100%; receita atinge em 100%. */
function situacao(tipo: MetaCategoria["tipo"], lancado: number, meta: number) {
  const fracao = meta > 0 ? lancado / meta : null;
  return {
    fracao,
    estourou: tipo === "despesa" && lancado > meta,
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

function ItemCategoria({ c }: { c: MetaCategoria }) {
  const s = situacao(c.tipo, c.lancado, c.meta);
  return (
    <li className="grid gap-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 text-sm">
        <span className="min-w-0 font-medium break-words">{c.nome}</span>
        <span className="ml-auto flex shrink-0 items-baseline gap-2 tabular-nums">
          <span className="text-muted-foreground">
            {formatarBRL(c.lancado)} /{" "}
            {c.meta > 0 ? formatarBRL(c.meta) : "sem meta"}
          </span>
          <Percentual {...s} />
        </span>
      </div>
      <Barra {...s} rotulo={`Meta de ${c.nome}`} />
      {s.estourou && (
        <span className="flex items-center gap-1 text-xs text-destructive">
          <AlertTriangle className="size-3" />
          {formatarBRL(c.lancado - c.meta)} acima da meta
        </span>
      )}
      {s.atingiu && (
        <span className="flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400">
          <CircleCheck className="size-3" />
          Meta atingida
        </span>
      )}
    </li>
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
              <ul className="grid gap-x-8 gap-y-4 md:grid-cols-2">
                {lista.map((c) => (
                  <ItemCategoria key={c.id} c={c} />
                ))}
              </ul>
            </section>
          ),
      )}
    </div>
  );
}
