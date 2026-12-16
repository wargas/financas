"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { OrigemDespezzas } from "@/lib/despezzas";
import type { ConsultaImportacao } from "@/lib/importacao/tipos";

const TODAS = "todas";

/**
 * Filtros da importação, sempre por período: os campos só preenchem o formulário;
 * a busca acontece no botão Buscar. `children` são os resultados da consulta atual.
 */
export function FiltrosImportacao({
  consulta,
  origens,
  children,
}: {
  consulta: ConsultaImportacao;
  origens: { contas: OrigemDespezzas[]; cartoes: OrigemDespezzas[] } | null;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [navegando, startTransition] = useTransition();
  const [origem, setOrigem] = useState(consulta.origem ?? TODAS);
  const [busca, setBusca] = useState(consulta.busca ?? "");
  const [de, setDe] = useState(consulta.de);
  const [ate, setAte] = useState(consulta.ate);

  function buscarPeriodo() {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries({
      de,
      ate,
      busca: busca.trim(),
      origem: origem === TODAS ? null : origem,
    }))
      if (v) params.set(k, v);
    startTransition(() => router.push(`/importar?${params}`));
  }

  const itensOrigem: Record<string, string> = {
    [TODAS]: "Todas as contas e cartões",
    ...Object.fromEntries(
      (origens?.contas ?? []).map((c) => [`conta:${c.id}`, c.nome]),
    ),
    ...Object.fromEntries(
      (origens?.cartoes ?? []).map((c) => [
        `cartao:${c.id}`,
        c.banco ? `${c.nome} · ${c.banco}` : c.nome,
      ]),
    ),
  };

  const seletorOrigem = origens && (
    <label className="flex flex-col gap-1 text-xs text-muted-foreground">
      Conta / cartão
      <Select
        items={itensOrigem}
        value={origem}
        onValueChange={(v) => setOrigem(String(v ?? TODAS))}
      >
        <SelectTrigger size="sm" className="w-64">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={TODAS}>Todas as contas e cartões</SelectItem>
          {(
            [
              ["Contas", "conta", origens.contas],
              ["Cartões", "cartao", origens.cartoes],
            ] as const
          ).map(([rotulo, prefixo, lista]) =>
            lista.length ? (
              <SelectGroup key={prefixo}>
                <SelectLabel>{rotulo}</SelectLabel>
                {lista.map((o) => (
                  <SelectItem key={o.id} value={`${prefixo}:${o.id}`}>
                    {itensOrigem[`${prefixo}:${o.id}`]}
                  </SelectItem>
                ))}
              </SelectGroup>
            ) : null,
          )}
        </SelectContent>
      </Select>
    </label>
  );

  return (
    <>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          buscarPeriodo();
        }}
      >
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          De
          <Input
            type="date"
            value={de}
            onChange={(e) => setDe(e.target.value)}
            className="h-8 w-36"
            required
          />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Até
          <Input
            type="date"
            value={ate}
            onChange={(e) => setAte(e.target.value)}
            className="h-8 w-36"
            required
          />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Trecho da descrição (opcional)
          <Input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Ex.: mercado, Netflix…"
            className="h-8 w-56"
          />
        </label>
        {seletorOrigem}
        <Button type="submit" size="sm" disabled={navegando}>
          <Search /> Buscar
        </Button>
        {navegando && (
          <Loader2
            className="mb-1.5 size-4 animate-spin text-muted-foreground"
            aria-label="Carregando"
          />
        )}
      </form>
      {children}
    </>
  );
}
