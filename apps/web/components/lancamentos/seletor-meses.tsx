"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  Loader2,
} from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  chaveMes,
  deslocarMes,
  hojeISO,
  lerMes,
  MAX_MESES_SELECIONADOS,
  rotuloMeses,
} from "@financas/core/datas";
import type { VisaoMes } from "@financas/core/lancamentos/tipos";
import { urlLancamentos } from "@financas/core/lancamentos/url";
import { cn } from "@/lib/utils";

const NOMES = [
  "jan",
  "fev",
  "mar",
  "abr",
  "mai",
  "jun",
  "jul",
  "ago",
  "set",
  "out",
  "nov",
  "dez",
];

const deslocar = (chaves: string[], n: number) =>
  chaves.map((c) => chaveMes(deslocarMes(lerMes(c), n)));

/** Intervalo de meses entre dois "YYYY-MM" (inclusive, em qualquer ordem). */
function intervalo(a: string, b: string) {
  const [ini, fim] = a < b ? [a, b] : [b, a];
  const saida: string[] = [];
  for (let c = ini; c <= fim; c = chaveMes(deslocarMes(lerMes(c), 1)))
    saida.push(c);
  return saida;
}

/**
 * Navegação por mês com seleção de vários meses: as setas movem a seleção inteira;
 * o rótulo abre um calendário de meses (clique alterna, Shift+clique seleciona o intervalo).
 */
export function SeletorMeses({
  selecionados,
  visao,
}: {
  selecionados: string[];
  visao: VisaoMes;
}) {
  const router = useRouter();
  // Os filtros da lista ficam na URL; a navegação de meses os mantém.
  const atual = useSearchParams();
  const [aberto, setAberto] = useState(false);
  const [escolha, setEscolha] = useState<string[]>(selecionados);
  const [ano, setAno] = useState(() =>
    Number(selecionados.at(-1)!.slice(0, 4)),
  );
  const [ancora, setAncora] = useState<string | null>(null);
  const [navegando, startNavegar] = useTransition();
  const rotulo = rotuloMeses(selecionados);
  const mesAtual = hojeISO().slice(0, 7);
  const estiloSeta = buttonVariants({ variant: "outline", size: "icon-sm" });

  function abrir(novo: boolean) {
    if (novo) {
      // Recomeça da seleção atual a cada abertura.
      setEscolha(selecionados);
      setAno(Number(selecionados.at(-1)!.slice(0, 4)));
      setAncora(null);
    }
    setAberto(novo);
  }

  function clicar(chave: string, comShift: boolean) {
    setEscolha((atual) => {
      if (comShift && ancora)
        return [...new Set([...atual, ...intervalo(ancora, chave)])].sort();
      return atual.includes(chave)
        ? atual.filter((c) => c !== chave)
        : [...atual, chave].sort();
    });
    setAncora(chave);
  }

  function ir(chaves: string[]) {
    startNavegar(() => router.push(urlLancamentos(chaves, visao, atual)));
  }

  function aplicar() {
    abrir(false);
    ir(escolha);
  }

  const doAno = (a: number) =>
    NOMES.map((_, i) => chaveMes({ ano: a, mes: i + 1 }));
  const excedeu = escolha.length > MAX_MESES_SELECIONADOS;

  return (
    <div className="flex items-center gap-1">
      <Link
        href={urlLancamentos(deslocar(selecionados, -1), visao, atual)}
        className={estiloSeta}
        aria-label="Período anterior"
        title={
          selecionados.length > 1 ? "Voltar a seleção um mês" : "Mês anterior"
        }
      >
        <ChevronLeft />
      </Link>
      <Popover open={aberto} onOpenChange={abrir}>
        <PopoverTrigger
          render={
            <Button
              variant="ghost"
              size="sm"
              className="min-w-20 gap-1.5 font-medium tabular-nums md:min-w-36"
              aria-label={`Meses: ${rotulo.completo}. Escolher meses`}
            >
              {navegando ? (
                <Loader2 className="animate-spin" />
              ) : (
                <CalendarRange className="opacity-60" />
              )}
              <span className="md:hidden">{rotulo.curto}</span>
              <span className="max-md:hidden">{rotulo.completo}</span>
            </Button>
          }
        />
        <PopoverContent align="center" className="w-72 gap-3">
          <div className="flex items-center justify-between">
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => setAno((a) => a - 1)}
              aria-label="Ano anterior"
            >
              <ChevronLeft />
            </Button>
            <span className="text-sm font-semibold tabular-nums">{ano}</span>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => setAno((a) => a + 1)}
              aria-label="Próximo ano"
            >
              <ChevronRight />
            </Button>
          </div>
          <div
            className="grid grid-cols-4 gap-1.5"
            role="group"
            aria-label={`Meses de ${ano}`}
          >
            {doAno(ano).map((chave, i) => {
              const marcado = escolha.includes(chave);
              return (
                <button
                  key={chave}
                  type="button"
                  aria-pressed={marcado}
                  onClick={(e) => clicar(chave, e.shiftKey)}
                  className={cn(
                    "rounded-xl py-2 text-sm transition-colors hover:bg-muted",
                    marcado &&
                      "bg-primary font-medium text-primary-foreground hover:bg-primary/90",
                    chave === mesAtual && !marcado && "ring-1 ring-primary/60",
                  )}
                >
                  {NOMES[i]}
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Button
              variant="outline"
              size="xs"
              onClick={() => setEscolha(doAno(ano))}
            >
              Ano todo
            </Button>
            <Button
              variant="outline"
              size="xs"
              onClick={() =>
                setEscolha(
                  intervalo(
                    `${ano}-01`,
                    mesAtual < `${ano}-12` ? mesAtual : `${ano}-12`,
                  ),
                )
              }
              disabled={`${ano}-01` > mesAtual}
            >
              Até hoje
            </Button>
            <Button
              variant="outline"
              size="xs"
              onClick={() => setEscolha([mesAtual])}
            >
              Mês atual
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            {excedeu
              ? `Escolha no máximo ${MAX_MESES_SELECIONADOS} meses.`
              : escolha.length
                ? `${rotuloMeses(escolha).completo} · ${escolha.length} ${escolha.length === 1 ? "mês" : "meses"}`
                : "Nenhum mês escolhido."}
            <span className="block max-md:hidden">
              Shift+clique seleciona um intervalo.
            </span>
          </p>
          <Button onClick={aplicar} disabled={!escolha.length || excedeu}>
            Ver lançamentos
          </Button>
        </PopoverContent>
      </Popover>
      <Link
        href={urlLancamentos(deslocar(selecionados, 1), visao, atual)}
        className={estiloSeta}
        aria-label="Próximo período"
        title={
          selecionados.length > 1 ? "Avançar a seleção um mês" : "Próximo mês"
        }
      >
        <ChevronRight />
      </Link>
    </div>
  );
}
