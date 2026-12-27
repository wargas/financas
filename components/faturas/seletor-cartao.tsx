"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

/** Troca o cartão da página de detalhe da fatura, mantendo o mês. */
export function SeletorCartao({
  cartoes,
  cartaoId,
  mes,
}: {
  cartoes: { id: string; nome: string }[];
  cartaoId: string;
  mes: string;
}) {
  const router = useRouter();
  const [pendente, startTransition] = useTransition();
  const itens = Object.fromEntries(cartoes.map((c) => [c.id, c.nome]));

  return (
    <Select
      items={itens}
      value={cartaoId}
      onValueChange={(v) =>
        v &&
        v !== cartaoId &&
        startTransition(() => router.push(`/faturas/${v}/${mes}`))
      }
    >
      <SelectTrigger size="sm" className="max-w-56" aria-label="Cartão">
        {pendente && <Loader2 className="animate-spin" />}
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="end" alignItemWithTrigger={false}>
        {cartoes.map((c) => (
          <SelectItem key={c.id} value={c.id}>
            {c.nome}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
