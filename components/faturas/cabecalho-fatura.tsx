"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ChevronLeft, ChevronRight, List } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { formatarCompetencia, mesValido } from "@/lib/datas";
import { somarMesesFatura } from "@/lib/faturas/ciclo";
import { SeletorCartao } from "./seletor-cartao";

type Cartao = { id: string; nome: string };

// Cartões vistos na última página de fatura carregada. Ficam na memória do
// navegador para o cabeçalho continuar com o nome e o seletor enquanto a próxima
// fatura (outro cartão ou mês) carrega.
let cartoesConhecidos: Cartao[] = [];

/**
 * Cabeçalho da página de detalhe da fatura: nome do cartão e mês, seletor de
 * cartão, link para todas as faturas e setas de mês. Com os dados (página
 * carregada), guarda os cartões; sem eles (enquanto carrega), lê o cartão e o mês
 * da URL e usa os cartões guardados.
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
  if (!mes) return <PageHeader titulo={nome} />;

  const href = (m: string) => `/faturas/${cartaoId}/${m}`;
  const voltar = `/faturas?${new URLSearchParams({ ano: mes.slice(0, 4), aba: "faturas", mes: mes.slice(5, 7) })}`;

  return (
    <PageHeader titulo={`${nome} · ${formatarCompetencia(mes)}`}>
      {lista.length > 1 && (
        <SeletorCartao cartoes={lista} cartaoId={cartaoId} mes={mes} />
      )}
      <Button
        variant="ghost"
        size="sm"
        nativeButton={false}
        render={<Link href={voltar} />}
      >
        <List /> Todas as faturas
      </Button>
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
