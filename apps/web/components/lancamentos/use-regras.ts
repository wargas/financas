"use client";

import { useEffect, useState } from "react";
import { regrasParaSugestao } from "@/lib/regras/actions";

export type RegraSugestao = {
  id: number;
  termo: string;
  categoriaId: number;
  tipo: string;
};

// Uma consulta por carregamento da página: o formulário abre e fecha várias vezes.
let consulta: Promise<RegraSugestao[]> | null = null;

/** As regras de categorização do usuário (vazio enquanto carrega ou se falhar). */
export function useRegrasCategorizacao() {
  const [regras, setRegras] = useState<RegraSugestao[]>([]);
  useEffect(() => {
    consulta ??= regrasParaSugestao().then((r) => {
      if (!r.ok) consulta = null; // tenta de novo na próxima vez
      return r.ok ? r.dados : [];
    });
    let ativo = true;
    void consulta.then((r) => ativo && setRegras(r));
    return () => {
      ativo = false;
    };
  }, []);
  return regras;
}
