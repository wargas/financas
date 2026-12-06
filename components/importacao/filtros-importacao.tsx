"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Loader2, Search } from "lucide-react";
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
import { hojeISO, somarDiasISO } from "@/lib/datas";
import type { OrigemDespezzas } from "@/lib/despezzas";
import type { ConsultaImportacao } from "@/lib/importacao/tipos";
import { cn } from "@/lib/utils";

type Modo = "dia" | "periodo";
const TODAS = "todas";

/** Monta a URL da importação só com os parâmetros preenchidos. */
function url(params: Record<string, string | null | undefined>) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) sp.set(k, v);
  return `/importar?${sp}`;
}

/**
 * Filtros da importação. "Por dia": dia e conta/cartão valem na hora. "Por período":
 * os campos só preenchem o formulário; a busca acontece no botão Buscar.
 * `children` (os resultados) só aparece enquanto o modo exibido é o da consulta atual.
 */
export function FiltrosImportacao({
  modo: modoInicial,
  consulta,
  origens,
  children,
}: {
  modo: Modo;
  consulta: ConsultaImportacao;
  origens: { contas: OrigemDespezzas[]; cartoes: OrigemDespezzas[] } | null;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [navegando, startTransition] = useTransition();
  const ano = hojeISO().slice(0, 4);
  const [modo, setModo] = useState<Modo>(modoInicial);
  const [origem, setOrigem] = useState(consulta.origem ?? TODAS);
  const [busca, setBusca] = useState(consulta.busca ?? "");
  const [de, setDe] = useState(
    modoInicial === "periodo" ? consulta.de : `${ano}-01-01`,
  );
  const [ate, setAte] = useState(
    modoInicial === "periodo" ? consulta.ate : `${ano}-12-31`,
  );
  const dia = modoInicial === "dia" ? consulta.de : hojeISO();
  const [diaDigitado, setDiaDigitado] = useState(dia);

  const ir = (href: string) => startTransition(() => router.push(href));
  const origemParam = origem === TODAS ? null : origem;
  const irParaDia = (d: string, o = origemParam) =>
    ir(url({ dia: d, origem: o }));
  const buscarPeriodo = (o = origemParam) =>
    ir(url({ de, ate, busca: busca.trim(), origem: o }));

  // Data digitada no modo dia: navega só quando a data está completa e parou de mudar
  // (digitar o ano gera datas intermediárias como 0002-11-10).
  useEffect(() => {
    if (
      modo !== "dia" ||
      diaDigitado === dia ||
      !/^(19|20)\d{2}-\d{2}-\d{2}$/.test(diaDigitado)
    )
      return;
    const t = setTimeout(() => irParaDia(diaDigitado), 600);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [diaDigitado]);

  function trocarModo(novo: Modo) {
    setModo(novo);
    // Voltar ao modo dia carrega o dia; o período espera o botão Buscar.
    if (novo === "dia" && modoInicial !== "dia") irParaDia(dia);
  }

  function trocarOrigem(nova: string) {
    setOrigem(nova);
    if (modo === "dia") irParaDia(dia, nova === TODAS ? null : nova);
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
        onValueChange={(v) => trocarOrigem(String(v ?? TODAS))}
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
      <div className="flex flex-wrap items-end gap-2">
        <div
          className="inline-flex rounded-lg bg-muted p-0.5"
          role="radiogroup"
          aria-label="Modo de importação"
        >
          {(
            [
              ["dia", "Por dia"],
              ["periodo", "Por período"],
            ] as const
          ).map(([m, nome]) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={modo === m}
              onClick={() => trocarModo(m)}
              className={cn(
                "rounded-md px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors",
                modo === m && "bg-background text-foreground shadow-sm",
              )}
            >
              {nome}
            </button>
          ))}
        </div>

        {modo === "dia" ? (
          <>
            <div className="flex items-center gap-1">
              <Button
                variant="outline"
                size="icon-sm"
                aria-label="Dia anterior"
                onClick={() => irParaDia(somarDiasISO(dia, -1))}
              >
                <ChevronLeft />
              </Button>
              <Input
                type="date"
                aria-label="Dia"
                value={diaDigitado}
                onChange={(e) => setDiaDigitado(e.target.value)}
                className="h-8 w-36"
              />
              <Button
                variant="outline"
                size="icon-sm"
                aria-label="Próximo dia"
                onClick={() => irParaDia(somarDiasISO(dia, 1))}
              >
                <ChevronRight />
              </Button>
            </div>
            {seletorOrigem}
          </>
        ) : (
          <form
            className="contents"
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
          </form>
        )}
        {navegando && (
          <Loader2
            className="mb-1.5 size-4 animate-spin text-muted-foreground"
            aria-label="Carregando"
          />
        )}
      </div>
      {modo === modoInicial ? (
        children
      ) : (
        <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
          Escolha o período e, se quiser, a descrição e a conta/cartão. Depois
          clique em <strong>Buscar</strong>.
        </p>
      )}
    </>
  );
}
