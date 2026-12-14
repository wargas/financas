"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { adicionarLancamentosAoCaixa } from "@/lib/caixa/actions";

/** Adiciona lançamentos ao fluxo de caixa e avisa o resultado, com atalho para o caixa. */
export function useAdicionarAoCaixa() {
  const router = useRouter();
  const [pendente, start] = useTransition();

  function adicionar(ids: number[], depois?: () => void) {
    start(async () => {
      const r = await adicionarLancamentosAoCaixa(ids);
      if (!r.ok) return void toast.error(r.erro);
      const { adicionados, jaExistiam, mes } = r.dados;
      const repetidos = jaExistiam
        ? `${jaExistiam} já ${jaExistiam === 1 ? "estava" : "estavam"} no caixa`
        : "";
      const abrir = { label: "Ver no caixa", onClick: () => router.push(`/caixa?mes=${mes}`) };
      if (!adicionados) toast.info(`Nada a adicionar: ${repetidos}`, { action: abrir });
      else
        toast.success(
          `${adicionados} ${adicionados === 1 ? "adicionado" : "adicionados"} ao fluxo de caixa`,
          { description: repetidos || undefined, action: abrir },
        );
      depois?.();
    });
  }

  return [pendente, adicionar] as const;
}
