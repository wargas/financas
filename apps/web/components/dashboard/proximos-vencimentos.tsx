import Link from "next/link";
import { CreditCard, HandCoins, Repeat } from "lucide-react";
import { PendentesList } from "@/components/dashboard/pendentes-list";
import { Skeleton } from "@/components/ui/skeleton";
import { diasEntre } from "@financas/core/assinaturas/calculo";
import {
  DIAS_VENCIMENTOS,
  proximosVencimentos,
  type Vencimento,
} from "@financas/core/dashboard/vencimentos";
import { formatarData } from "@financas/core/datas";
import { formatarBRL } from "@financas/core/format";
import type { LancamentoLinha } from "@financas/core/lancamentos/tipos";
import { cn } from "@/lib/utils";

const ICONE: Record<Vencimento["tipo"], typeof CreditCard> = {
  fatura: CreditCard,
  emprestimo: HandCoins,
  assinatura: Repeat,
};

/** "hoje", "amanhã", "em 3 dias", "há 2 dias". */
function quando(hoje: string, data: string) {
  const d = diasEntre(hoje, data);
  if (d === 0) return "hoje";
  if (d === 1) return "amanhã";
  if (d === -1) return "ontem";
  return d > 0 ? `em ${d} dias` : `há ${-d} dias`;
}

/**
 * O que vence nos próximos dias: os lançamentos pendentes do mês (dá para marcar
 * como pago) e, de outras telas, faturas, parcelas de empréstimo e assinaturas.
 */
export async function ProximosVencimentos({
  userId,
  hoje,
  pendentes,
}: {
  userId: string;
  hoje: string;
  pendentes: LancamentoLinha[];
}) {
  const itens = await proximosVencimentos(userId, hoje);
  const total = itens.reduce((s, i) => s + i.valor, 0);

  return (
    <div className="grid gap-5">
      <section className="grid gap-2">
        <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          Lançamentos pendentes no mês
        </h3>
        <PendentesList itens={pendentes} />
      </section>
      <section className="grid gap-2">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            Próximos {DIAS_VENCIMENTOS} dias
          </h3>
          {itens.length > 0 && (
            <span className="text-xs text-muted-foreground tabular-nums">
              {formatarBRL(total)}
            </span>
          )}
        </div>
        {!itens.length ? (
          <p className="text-sm text-muted-foreground">
            Nenhuma fatura, parcela ou assinatura vence nos próximos{" "}
            {DIAS_VENCIMENTOS} dias.
          </p>
        ) : (
          <ul className="divide-y">
            {itens.map((i) => {
              const Icone = ICONE[i.tipo];
              const atrasado = i.data < hoje;
              return (
                <li key={`${i.tipo}:${i.titulo}:${i.data}`}>
                  <Link
                    href={i.href}
                    className="-mx-2 flex items-center gap-3 rounded-md px-2 py-2 hover:bg-muted/60"
                  >
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-muted">
                      <Icone className="size-3.5 text-muted-foreground" aria-hidden />
                    </span>
                    <span className="grid min-w-0 flex-1">
                      <span className="truncate text-sm">{i.titulo}</span>
                      <span className="truncate text-xs text-muted-foreground">
                        {i.detalhe}
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block text-sm font-medium tabular-nums">
                        {formatarBRL(i.valor)}
                      </span>
                      <span
                        className={cn(
                          "block text-xs tabular-nums",
                          atrasado
                            ? "font-medium text-destructive"
                            : "text-muted-foreground",
                        )}
                        title={formatarData(i.data)}
                      >
                        {atrasado ? "atrasada · " : ""}
                        {quando(hoje, i.data)}
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

export function ProximosVencimentosCarregando({
  pendentes,
}: {
  pendentes: LancamentoLinha[];
}) {
  return (
    <div className="grid gap-5">
      <section className="grid gap-2">
        <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          Lançamentos pendentes no mês
        </h3>
        <PendentesList itens={pendentes} />
      </section>
      <div className="grid gap-2">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    </div>
  );
}
