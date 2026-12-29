"use client";

import { useMemo, useState, useTransition } from "react";
import { Copy, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { copiarMovimentos } from "@/lib/caixa/actions";
import type { MovimentoCaixa, FiltroCaixaPor } from "@financas/core/caixa/tipos";
import {
  chaveMes,
  deslocarMes,
  formatarCompetencia,
  formatarData,
  lerMes,
  somarMesesISO,
} from "@financas/core/datas";
import { formatarBRL } from "@financas/core/format";
import { cn } from "@/lib/utils";

const corEntrada = "text-emerald-700 dark:text-emerald-400";
const corSaida = "text-red-600 dark:text-red-400";

/** Mesma movimentação (descrição, tipo e valor), para avisar o que já está no mês. */
const chave = (m: MovimentoCaixa) =>
  `${m.descricao
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .trim()
    .toLowerCase()}|${m.tipo}|${m.valor}`;

/**
 * Botão + modal para copiar movimentações do mês anterior para o mês exibido,
 * no mesmo dia. As que já parecem existir no mês começam desmarcadas.
 */
export function CopiarDoMesAnterior({
  mes,
  por,
  anteriores,
  atuais,
}: {
  mes: string; // YYYY-MM (destino)
  /** As do mês anterior pela data ou pela competência (como o filtro da tela). */
  por: FiltroCaixaPor;
  anteriores: MovimentoCaixa[];
  atuais: MovimentoCaixa[];
}) {
  const origem = chaveMes(deslocarMes(lerMes(mes), -1));
  const [aberto, setAberto] = useState(false);
  const [marcados, setMarcados] = useState<Set<number>>(new Set());
  const [copiando, startCopiar] = useTransition();

  const existentes = useMemo(() => new Set(atuais.map(chave)), [atuais]);
  const itens = useMemo(
    () =>
      anteriores.map((m) => ({
        ...m,
        novaData: somarMesesISO(m.data, 1),
        repetido: existentes.has(chave(m)),
      })),
    [anteriores, existentes],
  );

  function abrir(novo: boolean) {
    // A cada abertura: tudo marcado, menos o que já parece estar no mês.
    if (novo)
      setMarcados(new Set(itens.filter((m) => !m.repetido).map((m) => m.id)));
    setAberto(novo);
  }

  const escolhidos = itens.filter((m) => marcados.has(m.id));
  const entradas = escolhidos
    .filter((m) => m.tipo === "entrada")
    .reduce((s, m) => s + m.valor, 0);
  const saidas = escolhidos
    .filter((m) => m.tipo === "saida")
    .reduce((s, m) => s + m.valor, 0);
  const todos = itens.length > 0 && escolhidos.length === itens.length;

  function alternar(id: number, marcado: boolean) {
    setMarcados((atual) => {
      const novo = new Set(atual);
      if (marcado) novo.add(id);
      else novo.delete(id);
      return novo;
    });
  }

  function copiar() {
    startCopiar(async () => {
      const r = await copiarMovimentos(origem, mes, [...marcados], por);
      if (!r.ok) return void toast.error(r.erro);
      const n = r.dados.copiados;
      toast.success(
        `${n} ${n === 1 ? "movimentação copiada" : "movimentações copiadas"} de ${formatarCompetencia(origem)}`,
      );
      setAberto(false);
    });
  }

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => abrir(true)}>
        <Copy /> Copiar do mês anterior
      </Button>
      <Dialog open={aberto} onOpenChange={abrir}>
        <DialogContent className="flex max-h-[85svh] flex-col sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Copiar de {formatarCompetencia(origem)}</DialogTitle>
            <DialogDescription>
              Escolha as movimentações para repetir em{" "}
              {formatarCompetencia(mes)}, no mesmo dia.
            </DialogDescription>
          </DialogHeader>

          {itens.length === 0 ? (
            <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
              Nenhuma entrada ou saída em {formatarCompetencia(origem)}.
            </p>
          ) : (
            <>
              <label className="flex items-center gap-2 border-b pb-2 text-sm font-medium">
                <Checkbox
                  checked={todos}
                  onCheckedChange={(v) =>
                    setMarcados(
                      new Set(v === true ? itens.map((m) => m.id) : []),
                    )
                  }
                />
                Selecionar todas ({itens.length})
              </label>
              <ul
                className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1"
                aria-label="Movimentações do mês anterior"
              >
                {itens.map((m) => (
                  <li key={m.id}>
                    <label
                      className={cn(
                        "flex cursor-pointer items-start gap-2 rounded-lg px-1 py-2 text-sm hover:bg-muted/50",
                        !marcados.has(m.id) && "text-muted-foreground",
                      )}
                    >
                      <Checkbox
                        checked={marcados.has(m.id)}
                        onCheckedChange={(v) => alternar(m.id, v === true)}
                        className="mt-0.5"
                        aria-label={m.descricao}
                      />
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="break-words">{m.descricao}</span>
                        <span className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground tabular-nums">
                          {formatarData(m.data)} → {formatarData(m.novaData)}
                          {m.repetido && (
                            <Badge
                              variant="outline"
                              className="font-normal"
                              title="Já há uma igual (descrição, tipo e valor) neste mês"
                            >
                              já existe
                            </Badge>
                          )}
                        </span>
                      </span>
                      <span
                        className={cn(
                          "shrink-0 tabular-nums whitespace-nowrap",
                          m.tipo === "entrada" ? corEntrada : corSaida,
                        )}
                      >
                        {m.tipo === "entrada" ? "+" : "−"}{" "}
                        {formatarBRL(m.valor)}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
              <p className="border-t pt-2 text-xs text-muted-foreground tabular-nums">
                {escolhidos.length}{" "}
                {escolhidos.length === 1 ? "selecionada" : "selecionadas"}
                {entradas > 0 && (
                  <span className={cn("ml-2", corEntrada)}>
                    + {formatarBRL(entradas)}
                  </span>
                )}
                {saidas > 0 && (
                  <span className={cn("ml-2", corSaida)}>
                    − {formatarBRL(saidas)}
                  </span>
                )}
              </p>
            </>
          )}

          <DialogFooter>
            <DialogClose render={<Button variant="outline">Cancelar</Button>} />
            <Button onClick={copiar} disabled={!escolhidos.length || copiando}>
              {copiando ? <Loader2 className="animate-spin" /> : <Copy />}
              Copiar {escolhidos.length || ""}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
