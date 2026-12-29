"use client";

import {
  CircleCheck,
  CircleDashed,
  EllipsisVertical,
  Landmark,
  Link2,
  Unlink,
  Pencil,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { LancamentoLinha } from "@financas/core/lancamentos/tipos";
import { cn } from "@/lib/utils";

/** "pago" / "recebido" / "pendente". */
export const rotuloStatus = (l: LancamentoLinha) =>
  l.pago ? (l.tipo === "receita" ? "recebido" : "pago") : "pendente";

/** Dica do ícone do Despezzas: importado ou cadastrado à mão e conciliado. */
export const rotuloOrigem = (l: LancamentoLinha) =>
  l.conciliado ? "Conciliado com o Despezzas" : "Importado do Despezzas";

/** Status do lançamento e menu com as ações dele (editar, caixa, pago). */
export function AcoesLancamento({
  lancamento: l,
  onEditar,
  onPago,
  onCaixa,
  onConciliar,
  onDesfazerConciliacao,
  caixaDesabilitado = false,
  className,
}: {
  lancamento: LancamentoLinha;
  onEditar: (l: LancamentoLinha) => void;
  onPago: (l: LancamentoLinha, pago: boolean) => void;
  onCaixa?: (l: LancamentoLinha) => void;
  /** Só para lançamentos manuais (sem vínculo com o Despezzas). */
  onConciliar?: (l: LancamentoLinha) => void;
  /** Só para lançamentos conciliados. */
  onDesfazerConciliacao?: (l: LancamentoLinha) => void;
  caixaDesabilitado?: boolean;
  className?: string;
}) {
  const status = rotuloStatus(l);
  return (
    <div className={cn("flex items-center gap-1", className)}>
      <span
        className={cn(
          "inline-flex items-center gap-1 text-xs",
          l.pago
            ? "text-emerald-700 dark:text-emerald-400"
            : "text-muted-foreground",
        )}
      >
        {l.pago ? (
          <CircleCheck className="size-3.5" />
        ) : (
          <CircleDashed className="size-3.5" />
        )}
        {status}
      </span>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={`Ações de ${l.descricao}`}
              title="Ações"
            />
          }
        >
          <EllipsisVertical />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-auto min-w-52">
          <DropdownMenuItem onClick={() => onPago(l, !l.pago)}>
            {l.pago ? <CircleDashed /> : <CircleCheck />}
            {l.pago
              ? "Marcar como pendente"
              : l.tipo === "receita"
                ? "Marcar como recebido"
                : "Marcar como pago"}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => onEditar(l)}>
            <Pencil />
            Editar
          </DropdownMenuItem>
          {onCaixa && (
            <DropdownMenuItem
              disabled={caixaDesabilitado}
              onClick={() => onCaixa(l)}
            >
              <Landmark />
              Adicionar ao fluxo de caixa
            </DropdownMenuItem>
          )}
          {onConciliar && !l.importado && (
            <DropdownMenuItem onClick={() => onConciliar(l)}>
              <Link2 />
              Conciliar com Despezzas
            </DropdownMenuItem>
          )}
          {onDesfazerConciliacao && l.conciliado && (
            <DropdownMenuItem onClick={() => onDesfazerConciliacao(l)}>
              <Unlink />
              Desfazer conciliação
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
