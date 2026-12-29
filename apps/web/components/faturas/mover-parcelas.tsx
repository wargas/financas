"use client";

import { useState, useTransition } from "react";
import {
  ArrowLeftRight,
  ChevronDown,
  Loader2,
  Redo2,
  Undo2,
} from "lucide-react";
import { toast } from "sonner";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatarCompetencia } from "@financas/core/datas";
import {
  adiarParcelas,
  anteciparParcelas,
  deslocarParcelasDaCompra,
} from "@/lib/faturas/actions";
import { somarMesesFatura } from "@financas/core/faturas/ciclo";
import { AnteciparParcelas, parcelasDepois } from "./antecipar-parcelas";

const classeBotao =
  "inline-flex items-center gap-1 rounded text-xs text-muted-foreground hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

/**
 * Menu "Mover" de uma compra na fatura: antecipar parcelas de faturas seguintes
 * para esta (abre a escolha das parcelas) e avançar as desta para a fatura
 * seguinte, só elas ou com as seguintes (deslocando a série uma fatura). Avançar
 * oferece desfazer no aviso.
 */
export function MoverParcelas({
  compra,
  mes,
  parcelas,
}: {
  compra: {
    id: number;
    descricao: string;
    valor: number;
    faturas: string[];
  };
  /** YYYY-MM desta fatura. */
  mes: string;
  /** Parcelas da compra nesta fatura. */
  parcelas: number[];
}) {
  const [pendente, startTransition] = useTransition();
  const proxima = somarMesesFatura(mes, 1);
  const primeira = Math.min(...parcelas);
  const temSeguintes = compra.faturas.some(
    (f, i) => i + 1 > primeira && f > mes,
  );
  const nomeProxima = formatarCompetencia(proxima);

  function avisar(texto: string, desfazer: () => Promise<{ ok: boolean }>) {
    toast.success(texto, {
      action: {
        label: "Desfazer",
        onClick: () =>
          startTransition(async () => {
            const r = await desfazer();
            if (!r.ok) toast.error("Não foi possível desfazer");
          }),
      },
    });
  }

  function soEsta() {
    startTransition(async () => {
      const r = await adiarParcelas(compra.id, parcelas, proxima);
      if (!r.ok) return void toast.error(r.erro);
      avisar(`${compra.descricao} foi para a fatura de ${nomeProxima}`, () =>
        anteciparParcelas(compra.id, parcelas, mes),
      );
    });
  }
  function comSeguintes() {
    startTransition(async () => {
      const r = await deslocarParcelasDaCompra(compra.id, primeira, 1);
      if (!r.ok) return void toast.error(r.erro);
      avisar(
        `${compra.descricao}: parcela ${primeira} e as seguintes avançaram uma fatura`,
        () => deslocarParcelasDaCompra(compra.id, primeira, -1),
      );
    });
  }

  const depois = parcelasDepois(compra, mes);
  const [antecipando, setAntecipando] = useState(false);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          disabled={pendente}
          onClick={(e) => e.stopPropagation()}
          className={classeBotao}
        >
          {pendente ? (
            <Loader2 className="size-3 animate-spin" aria-hidden />
          ) : (
            <ArrowLeftRight className="size-3" aria-hidden />
          )}
          Mover <ChevronDown className="size-3" aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          className="w-auto min-w-64"
          onClick={(e) => e.stopPropagation()}
        >
          {depois.length > 0 && (
            <>
              <DropdownMenuItem onClick={() => setAntecipando(true)}>
                <Undo2 />
                Antecipar parcelas para esta fatura…
              </DropdownMenuItem>
              <DropdownMenuSeparator />
            </>
          )}
          <DropdownMenuItem onClick={soEsta}>
            <Redo2 />
            {temSeguintes
              ? `Avançar só ${parcelas.length > 1 ? "estas parcelas" : "esta parcela"} para ${nomeProxima}`
              : `Avançar para ${nomeProxima}`}
          </DropdownMenuItem>
          {temSeguintes && (
            <DropdownMenuItem onClick={comSeguintes}>
              <Redo2 />
              Avançar esta e as seguintes, uma fatura cada
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {antecipando && (
        <AnteciparParcelas
          compra={compra}
          mes={mes}
          onClose={() => setAntecipando(false)}
        />
      )}
    </>
  );
}
