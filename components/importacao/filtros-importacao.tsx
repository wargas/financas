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
import type { ConsultaImportacao, TipoOrigem } from "@/lib/importacao/tipos";
import { cn } from "@/lib/utils";

const TODAS = "todas";
const GERAL = "geral";
type Tipo = TipoOrigem | typeof GERAL;
const TIPOS: [Tipo, string][] = [
  [GERAL, "Geral"],
  ["conta", "Contas"],
  ["cartao", "Cartões"],
];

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
  const [tipo, setTipo] = useState<Tipo>(consulta.tipoOrigem ?? GERAL);

  function buscarPeriodo(t = tipo, o = origem) {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries({
      de,
      ate,
      busca: busca.trim(),
      tipo: t === GERAL ? null : t,
      origem: o === TODAS ? null : o,
    }))
      if (v) params.set(k, v);
    startTransition(() => router.push(`/importar?${params}`));
  }

  // O tipo vale na hora; uma conta/cartão de outro tipo deixa de estar escolhida.
  function trocarTipo(novo: Tipo) {
    const o = novo === GERAL || origem.startsWith(`${novo}:`) ? origem : TODAS;
    setTipo(novo);
    setOrigem(o);
    buscarPeriodo(novo, o);
  }

  const itensOrigem: Record<string, string> = {
    [TODAS]:
      tipo === "conta"
        ? "Todas as contas"
        : tipo === "cartao"
          ? "Todos os cartões"
          : "Todas as contas e cartões",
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
        <SelectTrigger size="sm" className="w-56">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={TODAS}>{itensOrigem[TODAS]}</SelectItem>
          {(
            [
              ["Contas", "conta", origens.contas],
              ["Cartões", "cartao", origens.cartoes],
            ] as const
          ).map(([rotulo, prefixo, lista]) =>
            lista.length && (tipo === GERAL || tipo === prefixo) ? (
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
        <div className="flex flex-col gap-1 text-xs text-muted-foreground">
          <span id="tipo-origem">Origem</span>
          <div
            className="inline-flex h-8 items-center rounded-lg bg-muted p-0.5"
            role="radiogroup"
            aria-labelledby="tipo-origem"
          >
            {TIPOS.map(([t, nome]) => (
              <button
                key={t}
                type="button"
                role="radio"
                aria-checked={tipo === t}
                disabled={navegando}
                onClick={() => tipo !== t && trocarTipo(t)}
                className={cn(
                  "h-full rounded-md px-2.5 text-xs font-medium text-muted-foreground transition-colors",
                  tipo === t && "bg-background text-foreground shadow-sm",
                )}
              >
                {nome}
              </button>
            ))}
          </div>
        </div>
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
            className="h-8 w-44"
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
