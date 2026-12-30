"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { formatarCompetencia, mesValido } from "@financas/core/datas";
import { somarMesesFatura } from "@financas/core/faturas/ciclo";
import { SeletorCartao } from "./seletor-cartao";

type Cartao = { id: string; nome: string };

// Cartões vistos na última página de fatura carregada. Ficam na memória do
// navegador para o cabeçalho continuar com o nome e o seletor enquanto a próxima
// fatura (outro cartão ou mês) carrega.
let cartoesConhecidos: Cartao[] = [];

/**
 * Cabeçalho da página de detalhe da fatura: voltar para os cartões, o cartão como
 * título (um seletor para trocar, com mais de um) e o mês entre as setas. Com os
 * dados (página carregada), guarda os cartões; sem eles (enquanto carrega), lê o
 * cartão e o mês da URL e usa os cartões guardados.
 */
export function CabecalhoFatura({
  cartoes,
  cartaoId: cartaoIdCarregado,
  mes: mesCarregado,
}: {
  cartoes?: Cartao[];
  cartaoId?: string;
  mes?: string;
}) {
  const params = useParams<{ cartaoId?: string; mes?: string }>();
  useEffect(() => {
    if (cartoes) cartoesConhecidos = cartoes;
  }, [cartoes]);
  const lista = cartoes ?? cartoesConhecidos;
  const cartaoId =
    cartaoIdCarregado ?? decodeURIComponent(params.cartaoId ?? "");
  const mes = mesCarregado ?? mesValido(params.mes);
  const nome = lista.find((c) => c.id === cartaoId)?.nome ?? "Fatura";
  const titulo = (
    <span className="flex min-w-0 items-center gap-1">
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Voltar para os cartões"
        title="Voltar para os cartões"
        nativeButton={false}
        render={<Link href="/faturas" />}
      >
        <ArrowLeft />
      </Button>
      {lista.length > 1 && mes ? (
        <SeletorCartao
          cartoes={lista}
          cartaoId={cartaoId}
          mes={mes}
          comoTitulo
        />
      ) : (
        <span className="truncate px-1">{nome}</span>
      )}
    </span>
  );
  if (!mes) return <PageHeader titulo={titulo} />;

  const href = (m: string) => `/faturas/${cartaoId}/${m}`;

  return (
    <PageHeader atualizar titulo={titulo}>
      <nav className="flex items-center gap-1" aria-label="Fatura">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Fatura anterior"
          nativeButton={false}
          render={<Link href={href(somarMesesFatura(mes, -1))} />}
        >
          <ChevronLeft />
        </Button>
        <span
          className="min-w-20 text-center text-sm font-medium tabular-nums"
          aria-live="polite"
        >
          {formatarCompetencia(mes)}
        </span>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Próxima fatura"
          nativeButton={false}
          render={<Link href={href(somarMesesFatura(mes, 1))} />}
        >
          <ChevronRight />
        </Button>
      </nav>
    </PageHeader>
  );
}
