"use client";

import { useEffect, useState, useTransition } from "react";
import { CircleCheck, CloudDownload, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatarData } from "@financas/core/datas";
import { formatarBRL } from "@financas/core/format";
import {
  candidatosConciliacao,
  conciliarLancamento,
} from "@/lib/importacao/actions";
import type { CandidatoConciliacao } from "@financas/core/importacao/tipos";
import type { LancamentoLinha } from "@financas/core/lancamentos/tipos";
import { cn } from "@/lib/utils";

/** Escolhe o item do Despezzas que é o mesmo lançamento cadastrado à mão. */
export function ConciliarDialog({
  lancamento,
  onClose,
}: {
  lancamento: LancamentoLinha | null;
  onClose: () => void;
}) {
  return (
    <Dialog open={!!lancamento} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex max-h-[85svh] flex-col sm:max-w-xl">
        {lancamento && (
          <Conteudo key={lancamento.id} l={lancamento} onClose={onClose} />
        )}
      </DialogContent>
    </Dialog>
  );
}

const distancia = (dias: number) =>
  dias === 0
    ? "mesma data"
    : `${Math.abs(dias)} ${Math.abs(dias) === 1 ? "dia" : "dias"} ${dias > 0 ? "depois" : "antes"}`;

function Conteudo({ l, onClose }: { l: LancamentoLinha; onClose: () => void }) {
  const [candidatos, setCandidatos] = useState<CandidatoConciliacao[]>();
  const [janela, setJanela] = useState<number>();
  const [erro, setErro] = useState<string>();
  const [escolhido, setEscolhido] = useState<string>();
  const [salvando, startSalvar] = useTransition();

  useEffect(() => {
    let ativo = true;
    candidatosConciliacao(l.id).then((r) => {
      if (!ativo) return;
      if (!r.ok) return setErro(r.erro);
      const { candidatos, janela } = r.dados;
      setCandidatos(candidatos);
      setJanela(janela);
      // Um só candidato: já vem escolhido.
      if (candidatos.length === 1) setEscolhido(candidatos[0].chave);
    });
    return () => {
      ativo = false;
    };
  }, [l.id]);

  function conciliar() {
    if (!escolhido) return;
    startSalvar(async () => {
      const r = await conciliarLancamento({
        lancamentoId: l.id,
        chave: escolhido,
      });
      if (!r.ok) return void toast.error(r.erro);
      toast.success("Lançamento conciliado com o Despezzas", {
        description: r.dados.pago
          ? "Vinculado e marcado como pago."
          : "Vinculado: a importação não vai trazê-lo de novo.",
      });
      onClose();
    });
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Conciliar com o Despezzas</DialogTitle>
        <DialogDescription>
          {l.descricao} · {formatarData(l.data)} ·{" "}
          {l.tipo === "receita" ? "+" : "−"} {formatarBRL(l.valor)}. Escolha a
          transação do Despezzas que é este mesmo lançamento: ele mantém a
          descrição, a categoria e a data, e a importação não traz a transação
          de novo.
        </DialogDescription>
      </DialogHeader>

      <div className="-mx-6 min-h-0 flex-1 overflow-auto px-6">
        {erro ? (
          <p className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">
            {erro}
          </p>
        ) : !candidatos ? (
          <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Buscando no Despezzas…
          </p>
        ) : !candidatos.length ? (
          <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
            Nenhuma transação do Despezzas com o mesmo valor até{" "}
            {janela} {janela === 1 ? "dia" : "dias"} antes ou depois, que ainda não esteja no
            app.
          </p>
        ) : (
          <div
            role="radiogroup"
            aria-label="Transações do Despezzas"
            className="grid gap-2"
          >
            {candidatos.map((c) => {
              const marcado = escolhido === c.chave;
              // A descrição do Despezzas muitas vezes repete o título.
              const descricao =
                c.descricao && c.descricao.trim() !== c.titulo.trim()
                  ? c.descricao
                  : null;
              return (
                <button
                  key={c.chave}
                  type="button"
                  role="radio"
                  aria-checked={marcado}
                  onClick={() => setEscolhido(c.chave)}
                  className={cn(
                    "flex items-start gap-3 rounded-xl border p-3 text-left text-sm transition-colors hover:bg-muted/60",
                    marcado &&
                      "border-primary bg-primary/10 hover:bg-primary/10",
                  )}
                >
                  <CloudDownload
                    className={cn(
                      "mt-0.5 size-4 shrink-0",
                      marcado ? "text-primary" : "text-muted-foreground",
                    )}
                  />
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="flex items-start justify-between gap-2">
                      <span className="min-w-0 font-medium break-words">
                        {c.titulo}
                      </span>
                      <span className="shrink-0 font-medium tabular-nums">
                        {formatarBRL(c.valor)}
                      </span>
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {formatarData(c.data)} ({distancia(c.dias)})
                      {c.origem && ` · ${c.origem}`}
                    </span>
                    {(descricao || c.parcela || c.pago) && (
                      <span className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
                        {c.aVista ? (
                          <Badge variant="outline" className="font-normal">
                            compra em {c.parcela} (total)
                          </Badge>
                        ) : (
                          c.parcela && (
                            <Badge variant="outline" className="font-normal">
                              parcela {c.parcela}
                            </Badge>
                          )
                        )}
                        {c.pago && (
                          <Badge variant="secondary" className="font-normal">
                            {l.tipo === "receita" ? "recebido" : "pago"}
                          </Badge>
                        )}
                        {descricao && (
                          <span className="min-w-0 break-words">
                            {descricao}
                          </span>
                        )}
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Cancelar
        </Button>
        <Button onClick={conciliar} disabled={!escolhido || salvando}>
          {salvando ? <Loader2 className="animate-spin" /> : <CircleCheck />}
          Conciliar
        </Button>
      </DialogFooter>
    </>
  );
}
