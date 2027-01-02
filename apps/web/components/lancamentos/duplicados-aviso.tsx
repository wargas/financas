"use client";

import { useState, useTransition } from "react";
import { CloudDownload, Copy, Loader2, Merge, X } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatarData } from "@financas/core/datas";
import { formatarBRL } from "@financas/core/format";
import { ignorarDuplicados } from "@/lib/lancamentos/actions";
import type { LancamentoLinha } from "@financas/core/lancamentos/tipos";
import { UnificarDialog } from "./unificar-dialog";

export type GrupoDuplicadosVisao = {
  lancamentos: LancamentoLinha[];
  descricaoParecida: boolean;
};

const chaveGrupo = (g: GrupoDuplicadosVisao) =>
  g.lancamentos.map((l) => l.id).join("-");

/**
 * Aviso acima da lista quando há possíveis duplicados (mesmo tipo e valor, datas
 * próximas), com uma janela para revisar cada grupo: unificar ou marcar que não são.
 */
export function DuplicadosAviso({
  grupos,
}: {
  grupos: GrupoDuplicadosVisao[];
}) {
  const [aberto, setAberto] = useState(false);
  const [dispensado, setDispensado] = useState(false);
  const [unificando, setUnificando] = useState<GrupoDuplicadosVisao>();
  const [ignorando, setIgnorando] = useState<string>();
  const [, startIgnorar] = useTransition();

  if (!grupos.length) return null;
  const n = grupos.length;

  function naoSaoDuplicados(g: GrupoDuplicadosVisao) {
    const chave = chaveGrupo(g);
    setIgnorando(chave);
    startIgnorar(async () => {
      const r = await ignorarDuplicados(g.lancamentos.map((l) => l.id));
      setIgnorando(undefined);
      if (!r.ok) return void toast.error(r.erro);
      toast.success("Marcados como não duplicados", {
        description: "Este grupo não será sugerido de novo.",
      });
      if (n === 1) setAberto(false);
    });
  }

  return (
    <>
      {!dispensado && (
        <div className="mb-3 flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 py-1 pr-1 pl-3 text-sm">
          <Copy className="size-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
          <p
            className="min-w-0 flex-1 truncate"
            title="Lançamentos do mesmo tipo, com o mesmo valor e datas próximas"
          >
            <span className="font-medium">
              {n === 1 ? "1 possível duplicado" : `${n} possíveis duplicados`}
            </span>
            <span className="text-muted-foreground max-sm:hidden">
              {" "}
              · mesmo valor e datas próximas
            </span>
          </p>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 text-amber-700 hover:text-amber-800 dark:text-amber-400"
            onClick={() => setAberto(true)}
          >
            Revisar
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            className="size-7 text-muted-foreground"
            aria-label="Dispensar o aviso"
            title="Dispensar até recarregar a página"
            onClick={() => setDispensado(true)}
          >
            <X />
          </Button>
        </div>
      )}

      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent className="flex max-h-[85svh] flex-col sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Possíveis duplicados</DialogTitle>
            <DialogDescription>
              Lançamentos do mesmo tipo, com o mesmo valor e até 3 dias de
              diferença. Unifique os que são o mesmo gasto ou marque que não são
              duplicados para não ver o grupo de novo.
            </DialogDescription>
          </DialogHeader>
          <ul className="-mx-1 flex flex-col gap-2 overflow-y-auto px-1">
            {grupos.map((g) => {
              const chave = chaveGrupo(g);
              return (
                <li key={chave} className="rounded-xl border p-3">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                    <span className="text-sm font-semibold whitespace-nowrap tabular-nums">
                      {g.lancamentos.length} ×{" "}
                      {formatarBRL(g.lancamentos[0].valor)}
                      <span className="ml-1.5 font-normal text-muted-foreground">
                        {g.lancamentos[0].tipo === "receita"
                          ? "receita"
                          : "despesa"}
                      </span>
                    </span>
                    {g.descricaoParecida && (
                      <Badge variant="secondary" className="font-normal">
                        descrição parecida
                      </Badge>
                    )}
                  </div>
                  <ul className="flex flex-col gap-1 text-sm">
                    {g.lancamentos.map((l) => (
                      <li key={l.id} className="flex items-baseline gap-2">
                        <span className="w-12 shrink-0 text-xs text-muted-foreground tabular-nums">
                          {formatarData(l.data).slice(0, 5)}
                        </span>
                        <span className="min-w-0 flex-1 break-words">
                          {l.descricao}
                          {l.importado && (
                            <CloudDownload
                              aria-label="Importado do Despezzas"
                              className="ml-1.5 inline size-3.5 align-[-2px] text-muted-foreground"
                            >
                              <title>Importado do Despezzas</title>
                            </CloudDownload>
                          )}
                        </span>
                        <span className="shrink-0 truncate text-xs text-muted-foreground max-sm:max-w-24">
                          {l.categoriaNome}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-3 grid grid-cols-2 gap-2 sm:flex sm:justify-end">
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={ignorando === chave}
                      aria-label="Não são duplicados"
                      title="Não são duplicados: não sugerir este grupo de novo"
                      onClick={() => naoSaoDuplicados(g)}
                    >
                      {ignorando === chave ? (
                        <Loader2 className="animate-spin" />
                      ) : (
                        <X />
                      )}
                      <span className="sm:hidden">Ignorar</span>
                      <span className="max-sm:hidden">Não são duplicados</span>
                    </Button>
                    <Button size="sm" onClick={() => setUnificando(g)}>
                      <Merge />
                      Unificar…
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        </DialogContent>
      </Dialog>

      {unificando && (
        <UnificarDialog
          key={chaveGrupo(unificando)}
          lancamentos={unificando.lancamentos}
          aberto
          onAbertoChange={(v) => !v && setUnificando(undefined)}
          onUnificado={() => {
            setUnificando(undefined);
            if (n === 1) setAberto(false);
          }}
        />
      )}
    </>
  );
}
