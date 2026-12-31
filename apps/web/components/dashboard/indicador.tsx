import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { cn } from "@/lib/utils";

/** Selo ao lado do título: comparação com a meta ou o planejado. */
export type Selo = { texto: string; tom: "bom" | "ruim" | "atencao" | "neutro" };

const TOM_SELO: Record<Selo["tom"], string> = {
  bom: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
  ruim: "bg-destructive/10 text-destructive",
  atencao: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  neutro: "bg-muted text-muted-foreground",
};

const TOM_VALOR = {
  normal: "",
  negativo: "text-destructive",
  positivo: "text-emerald-700 dark:text-emerald-400",
  atencao: "text-amber-700 dark:text-amber-400",
};

/**
 * Cartão de indicador do dashboard. `destaque` deixa o valor maior (os que
 * importam para decidir); com `href` o cartão inteiro é um link, com uma seta.
 */
export function Indicador({
  titulo,
  valor,
  detalhe,
  href,
  destaque = false,
  selo,
  tom = "normal",
}: {
  titulo: string;
  valor: React.ReactNode;
  detalhe?: React.ReactNode;
  href?: string;
  destaque?: boolean;
  selo?: Selo | null;
  tom?: keyof typeof TOM_VALOR;
}) {
  return (
    <Card
      size="sm"
      className={cn(
        href && "group relative transition-colors hover:bg-muted/40",
        !destaque && "gap-2",
      )}
    >
      <CardHeader>
        <CardDescription
          className={cn("flex flex-wrap items-center gap-x-2 gap-y-1", href && "pr-5")}
        >
          {href ? (
            <Link href={href} className="after:absolute after:inset-0">
              {titulo}
            </Link>
          ) : (
            titulo
          )}
          {selo && (
            <span
              className={cn(
                "rounded-full px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap tabular-nums",
                TOM_SELO[selo.tom],
              )}
            >
              {selo.texto}
            </span>
          )}
          {href && (
            <ArrowUpRight
              aria-hidden
              className="absolute top-3 right-3 size-3.5 opacity-40 transition-opacity group-hover:opacity-100"
            />
          )}
        </CardDescription>
        <CardTitle
          className={cn(
            "tabular-nums",
            destaque ? "text-2xl md:text-3xl" : "text-lg",
            TOM_VALOR[tom],
          )}
        >
          {valor}
        </CardTitle>
      </CardHeader>
      {detalhe && (
        <CardContent className="text-xs text-muted-foreground">
          {detalhe}
        </CardContent>
      )}
    </Card>
  );
}

/** Título de um bloco do dashboard ("Este mês", "Próximos dias", "O ano"). */
export function TituloBloco({
  children,
  descricao,
}: {
  children: React.ReactNode;
  descricao?: string;
}) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 pt-2">
      <h2 className="text-sm font-semibold tracking-wide text-muted-foreground uppercase">
        {children}
      </h2>
      {descricao && (
        <p className="text-xs text-muted-foreground">{descricao}</p>
      )}
    </div>
  );
}
