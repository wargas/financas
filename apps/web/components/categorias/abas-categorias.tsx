"use client";

import { useState, type ReactNode } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export type AbaCategorias = "categorias" | "regras";

/**
 * Abas da página de categorias: as categorias e as regras de categorização. A aba
 * fica na URL (sem navegar), para recarregar no mesmo lugar; a primeira é o
 * padrão e não aparece na URL.
 */
export function AbasCategorias({
  abaInicial,
  categorias,
  regras,
  totalCategorias,
  totalRegras,
}: {
  abaInicial: AbaCategorias;
  categorias: ReactNode;
  regras: ReactNode;
  totalCategorias: number;
  totalRegras: number;
}) {
  const [aba, setAba] = useState<AbaCategorias>(abaInicial);
  function trocarAba(nova: AbaCategorias) {
    setAba(nova);
    const url = new URL(window.location.href);
    if (nova === "categorias") url.searchParams.delete("aba");
    else url.searchParams.set("aba", nova);
    window.history.replaceState(null, "", url);
  }
  const contagem = (n: number) => (
    <span className="text-xs text-muted-foreground tabular-nums">{n}</span>
  );
  return (
    <Tabs value={aba} onValueChange={(v) => trocarAba(v as AbaCategorias)}>
      <TabsList>
        <TabsTrigger value="categorias">
          Categorias {contagem(totalCategorias)}
        </TabsTrigger>
        <TabsTrigger value="regras">
          Regras de categorização {contagem(totalRegras)}
        </TabsTrigger>
      </TabsList>
      <TabsContent value="categorias" className="mt-2">
        {categorias}
      </TabsContent>
      <TabsContent value="regras" className="mt-2">
        {regras}
      </TabsContent>
    </Tabs>
  );
}
