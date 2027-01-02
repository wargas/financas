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

export type EstadoLancamento = "pago" | "pendente" | "atrasado";

/** Pago/recebido, pendente ou atrasado (pendente com data já passada). */
export function estadoLancamento(
  l: LancamentoLinha,
  hoje: string,
): EstadoLancamento {
  if (l.pago) return "pago";
  return !l.semEfeito && l.data < hoje ? "atrasado" : "pendente";
}

/** "Pago" / "Recebido" / "Pendente" / "A receber" / "Atrasado". */
export function rotuloStatus(l: LancamentoLinha, hoje: string) {
  const e = estadoLancamento(l, hoje);
  if (e === "atrasado") return "Atrasado";
  const receita = l.tipo === "receita";
  if (e === "pago") return receita ? "Recebido" : "Pago";
  return receita ? "A receber" : "Pendente";
}

const COR_ESTADO: Record<EstadoLancamento, { ponto: string; texto: string }> = {
  pago: {
    ponto: "bg-emerald-500",
    texto: "text-emerald-700 dark:text-emerald-400",
  },
  pendente: {
    ponto: "bg-amber-500",
    texto: "text-amber-700 dark:text-amber-400",
  },
  atrasado: { ponto: "bg-destructive", texto: "text-destructive" },
};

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
  hoje,
  acoesNoHover = false,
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
  /** Dia de hoje (YYYY-MM-DD), para saber o que está atrasado. */
  hoje: string;
  /** Na grade: editar e o menu só aparecem ao passar o mouse na linha. */
  acoesNoHover?: boolean;
  className?: string;
}) {
  const estado = estadoLancamento(l, hoje);
  const cor = COR_ESTADO[estado];
  // Com o menu aberto ou o foco no botão, as ações continuam visíveis.
  const classeAcao = acoesNoHover
    ? "opacity-0 transition-opacity focus-visible:opacity-100 data-[popup-open]:opacity-100 [.ag-row-hover_&]:opacity-100 [@media(hover:none)]:opacity-100"
    : undefined;
  return (
    <div className={cn("flex items-center gap-1", className)}>
      <span
        className={cn(
          "inline-flex min-w-0 items-center gap-1.5 text-xs font-medium",
          cor.texto,
        )}
        title={
          estado === "atrasado"
            ? `Pendente desde ${l.data.split("-").reverse().join("/")}`
            : undefined
        }
      >
        <span aria-hidden className={cn("size-2 shrink-0 rounded-full", cor.ponto)} />
        {rotuloStatus(l, hoje)}
      </span>
      {acoesNoHover && (
        <Button
          size="icon-sm"
          variant="ghost"
          className={cn("ml-auto", classeAcao)}
          aria-label={`Editar ${l.descricao}`}
          title="Editar"
          onClick={() => onEditar(l)}
        >
          <Pencil />
        </Button>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              size="icon-sm"
              variant="ghost"
              className={classeAcao}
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
