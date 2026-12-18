"use client";

import { useState, type ReactNode } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export type AbaFaturas = "cartoes" | "faturas" | "grafico";

/**
 * Abas da página de cartões. A aba fica na URL (sem navegar), para recarregar no
 * mesmo lugar; a primeira (Cartões) é o padrão e não aparece na URL.
 */
export function AbasFaturas({
  abaInicial,
  cartoes,
  faturas,
  grafico,
}: {
  abaInicial: AbaFaturas;
  cartoes: ReactNode;
  faturas: ReactNode;
  grafico: ReactNode;
}) {
  const [aba, setAba] = useState<AbaFaturas>(abaInicial);
  function trocarAba(nova: AbaFaturas) {
    setAba(nova);
    const url = new URL(window.location.href);
    if (nova === "cartoes") url.searchParams.delete("aba");
    else url.searchParams.set("aba", nova);
    window.history.replaceState(null, "", url);
  }
  // contain inline-size: a largura das tabelas não entra na conta da página; sem isso a
  // tabela larga das faturas alarga a página inteira em vez de rolar dentro da própria caixa.
  return (
    <Tabs
      value={aba}
      onValueChange={(v) => trocarAba(v as AbaFaturas)}
      className="[contain:inline-size]"
    >
      <TabsList>
        <TabsTrigger value="cartoes">Cartões</TabsTrigger>
        <TabsTrigger value="faturas">Faturas</TabsTrigger>
        <TabsTrigger value="grafico">Gráfico</TabsTrigger>
      </TabsList>
      <TabsContent value="cartoes" className="mt-2">
        {cartoes}
      </TabsContent>
      <TabsContent value="faturas" className="mt-2 flex flex-col gap-4">
        {faturas}
      </TabsContent>
      <TabsContent value="grafico" className="mt-2">
        {grafico}
      </TabsContent>
    </Tabs>
  );
}
