"use client";

import { useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CircleAlert,
  Clock,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { haQuanto } from "@financas/core/contas";
import type { ContaDespezzas } from "@financas/core/despezzas";
import { formatarBRL } from "@financas/core/format";
import { cn } from "@/lib/utils";

/** Sem sincronizar há mais que isso, a conta é marcada como desatualizada. */
const HORAS_DESATUALIZADA = 24;

const SUBTIPOS: Record<string, string> = {
  CHECKING_ACCOUNT: "Conta corrente",
  SAVINGS_ACCOUNT: "Poupança",
};

const dataHora = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Sao_Paulo",
});

type Campo = "nome" | "atualizadaEm" | "saldo";
type Ordem = { campo: Campo; direcao: "asc" | "desc" } | null;

/** Primeiro clique: nome de A a Z; atualização e saldo do maior para o menor. */
const DIRECAO_INICIAL: Record<Campo, "asc" | "desc"> = {
  nome: "asc",
  atualizadaEm: "desc",
  saldo: "desc",
};

const porNome = new Intl.Collator("pt-BR", {
  sensitivity: "base",
  numeric: true,
});

function comparar(a: ContaDespezzas, b: ContaDespezzas, campo: Campo): number {
  if (campo === "nome") return porNome.compare(a.nome, b.nome);
  if (campo === "saldo") return a.saldo - b.saldo;
  return (
    (a.atualizadaEm ? Date.parse(a.atualizadaEm) : 0) -
    (b.atualizadaEm ? Date.parse(b.atualizadaEm) : 0)
  );
}

export function TabelaContas({
  contas,
  agora,
}: {
  contas: ContaDespezzas[];
  agora: number;
}) {
  const [ordem, setOrdem] = useState<Ordem>(null);

  const ordenadas = useMemo(() => {
    if (!ordem) return contas;
    const sinal = ordem.direcao === "asc" ? 1 : -1;
    return [...contas].sort((a, b) => {
      // Sem data de atualização fica sempre no fim.
      if (ordem.campo === "atualizadaEm" && !a.atualizadaEm !== !b.atualizadaEm)
        return a.atualizadaEm ? -1 : 1;
      return (
        sinal * comparar(a, b, ordem.campo) || porNome.compare(a.nome, b.nome)
      );
    });
  }, [contas, ordem]);

  // Clique alterna a direção; o terceiro clique volta à ordem do Despezzas.
  function ordenar(campo: Campo) {
    setOrdem((atual) => {
      if (atual?.campo !== campo)
        return { campo, direcao: DIRECAO_INICIAL[campo] };
      if (atual.direcao === DIRECAO_INICIAL[campo])
        return { campo, direcao: atual.direcao === "asc" ? "desc" : "asc" };
      return null;
    });
  }

  const cabecalho = (
    campo: Campo,
    rotulo: string,
    className?: string,
    alinharDireita?: boolean,
  ) => {
    const ativa = ordem?.campo === campo ? ordem.direcao : null;
    const Icone =
      ativa === "asc" ? ArrowUp : ativa === "desc" ? ArrowDown : ArrowUpDown;
    return (
      <TableHead
        className={className}
        aria-sort={
          ativa === "asc"
            ? "ascending"
            : ativa === "desc"
              ? "descending"
              : "none"
        }
      >
        <button
          type="button"
          onClick={() => ordenar(campo)}
          className={cn(
            "inline-flex items-center gap-1 rounded-sm hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring",
            alinharDireita && "flex-row-reverse",
            !ativa && "text-foreground/80",
          )}
          title={`Ordenar por ${rotulo.toLowerCase()}`}
        >
          {rotulo}
          <Icone
            className={cn("size-3.5", !ativa && "text-muted-foreground")}
          />
        </button>
      </TableHead>
    );
  };

  return (
    <Card className="py-0">
      <Table>
        <TableHeader>
          <TableRow>
            {cabecalho("nome", "Conta", "pl-4")}
            <TableHead className="max-md:hidden">Situação</TableHead>
            {cabecalho("atualizadaEm", "Atualização", "max-md:hidden")}
            {cabecalho("saldo", "Saldo", "pr-4 text-right", true)}
          </TableRow>
        </TableHeader>
        <TableBody>
          {ordenadas.map((c) => (
            <LinhaConta key={c.id} conta={c} agora={agora} />
          ))}
        </TableBody>
      </Table>
    </Card>
  );
}

function LinhaConta({
  conta: c,
  agora,
}: {
  conta: ContaDespezzas;
  agora: number;
}) {
  const desatualizada =
    c.conectada &&
    c.atualizadaEm &&
    agora - new Date(c.atualizadaEm).getTime() >
      HORAS_DESATUALIZADA * 3_600_000;
  const detalhe = [
    c.banco,
    c.subtipo ? (SUBTIPOS[c.subtipo] ?? c.subtipo) : null,
    !c.conectada && "Manual",
  ]
    .filter(Boolean)
    .join(" · ");
  const situacao = (c.precisaAtencao || desatualizada || !c.noSaldoTotal) && (
    <div className="flex flex-wrap gap-1.5">
      {c.precisaAtencao && (
        <Badge
          variant="destructive"
          className="max-md:h-auto max-md:whitespace-normal"
        >
          <CircleAlert />
          Conexão precisa de atenção
        </Badge>
      )}
      {desatualizada && !c.precisaAtencao && (
        <Badge variant="secondary">Desatualizada</Badge>
      )}
      {!c.noSaldoTotal && <Badge variant="outline">Fora do saldo total</Badge>}
    </div>
  );

  return (
    <TableRow>
      <TableCell className="pl-4 max-md:whitespace-normal">
        <div className="flex items-center gap-3">
          {c.logo ? (
            // Logos de bancos vêm de CDNs externos; não vale configurar o next/image para isso.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={c.logo}
              alt=""
              className="size-8 shrink-0 rounded-md bg-muted object-contain p-1"
            />
          ) : (
            <div className="size-8 shrink-0 rounded-md bg-muted" />
          )}
          <div className="min-w-0">
            <p className="font-medium md:truncate">{c.nome}</p>
            {detalhe && (
              <p className="text-xs text-muted-foreground md:truncate">
                {detalhe}
              </p>
            )}
            {/* No celular, situação e atualização ficam sob o nome. */}
            <div className="mt-1 flex flex-col gap-1 md:hidden">
              {c.atualizadaEm && (
                <span className="text-xs text-muted-foreground">
                  {haQuanto(c.atualizadaEm, agora)}
                </span>
              )}
              {situacao}
            </div>
          </div>
        </div>
      </TableCell>
      <TableCell className="max-md:hidden">{situacao}</TableCell>
      <TableCell className="text-muted-foreground max-md:hidden">
        {c.atualizadaEm ? (
          <span
            className="flex items-center gap-1"
            title={c.conectada ? "Sincronizada" : "Editada"}
          >
            <Clock className="size-3.5" />
            {dataHora.format(new Date(c.atualizadaEm))}{" "}
            <span className="text-xs">({haQuanto(c.atualizadaEm, agora)})</span>
          </span>
        ) : (
          "—"
        )}
      </TableCell>
      <TableCell
        className={cn(
          "pr-4 text-right font-semibold tabular-nums",
          c.saldo < 0 && "text-destructive",
        )}
      >
        {formatarBRL(c.saldo)}
      </TableCell>
    </TableRow>
  );
}
