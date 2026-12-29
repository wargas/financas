"use client";

import {
  useEffect,
  useOptimistic,
  useRef,
  useState,
  useTransition,
} from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatarData } from "@financas/core/datas";
import {
  diasPrimeiroPeriodo,
  formatarTaxa,
  tabelaParcelas,
} from "@financas/core/emprestimos/calculo";
import { marcarParcelas } from "@/lib/emprestimos/actions";
import type { Emprestimo } from "@financas/core/emprestimos/tipos";
import { formatarBRL } from "@financas/core/format";
import { cn } from "@/lib/utils";

/** Tabela das parcelas de um empréstimo (Tabela Price). */
export function ParcelasDialog({
  emprestimo,
  hoje,
  onClose,
}: {
  emprestimo: Emprestimo | null;
  hoje: string;
  onClose: () => void;
}) {
  return (
    <Dialog open={!!emprestimo} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex max-h-[90svh] flex-col sm:max-w-5xl">
        {emprestimo && <Conteudo e={emprestimo} hoje={hoje} />}
      </DialogContent>
    </Dialog>
  );
}

function Conteudo({ e, hoje }: { e: Emprestimo; hoje: string }) {
  // Marcações à mão aparecem na hora; o servidor confirma em seguida.
  const [marcacoes, aplicarMarcacao] = useOptimistic(
    e.marcacoes,
    (atual, m: { numeros: number[]; paga: boolean }) => ({
      ...atual,
      ...Object.fromEntries(m.numeros.map((n) => [n, m.paga])),
    }),
  );
  const [, startMarcar] = useTransition();
  const linhas = tabelaParcelas(
    { ...e, marcacoes, taxa: e.taxaPercentual / 100 },
    hoje,
  );
  const comData = !!e.primeiraParcela;
  const nome = (l: (typeof linhas)[number]) =>
    l.balao ? "o balão" : `a parcela ${l.numero}`;
  const proxima = linhas.find((l) => l.paga === false)?.numero;
  const total = (f: (l: (typeof linhas)[number]) => number) =>
    linhas.reduce((s, l) => s + f(l), 0);
  const emAberto = linhas.filter((l) => l.paga === false);

  // Seleção de parcelas em aberto para simular a antecipação.
  const [selecionadas, setSelecionadas] = useState<Set<number>>(new Set());
  const ancora = useRef<number | null>(null);
  const escolhidas = emAberto.filter((l) => selecionadas.has(l.numero));
  const noVencimento = escolhidas.reduce((s, l) => s + l.parcela, 0);
  const hojeVale = escolhidas.reduce((s, l) => s + (l.valorAtual ?? 0), 0);
  const todas = emAberto.length > 0 && escolhidas.length === emAberto.length;

  /** Marca/desmarca; com Shift, aplica ao intervalo desde o último clique. */
  function alternar(numero: number, marcar: boolean, comShift: boolean) {
    setSelecionadas((atual) => {
      const nova = new Set(atual);
      const [de, ate] =
        comShift && ancora.current !== null
          ? [Math.min(ancora.current, numero), Math.max(ancora.current, numero)]
          : [numero, numero];
      for (const l of emAberto)
        if (l.numero >= de && l.numero <= ate) {
          if (marcar) nova.add(l.numero);
          else nova.delete(l.numero);
        }
      return nova;
    });
    ancora.current = numero;
  }

  function marcar(numeros: number[], paga: boolean) {
    if (paga)
      setSelecionadas((atual) => {
        const nova = new Set(atual);
        for (const n of numeros) nova.delete(n);
        return nova;
      });
    startMarcar(async () => {
      aplicarMarcacao({ numeros, paga });
      const r = await marcarParcelas({ emprestimoId: e.id, numeros, paga });
      if (!r.ok) toast.error(r.erro);
      else if (numeros.length > 1)
        toast.success(`${numeros.length} parcelas marcadas como pagas`);
    });
  }

  // Abre rolado até a próxima parcela.
  const refProxima = useRef<HTMLTableRowElement>(null);
  useEffect(() => {
    refProxima.current?.scrollIntoView({ block: "center" });
  }, []);

  return (
    <>
      <DialogHeader>
        <DialogTitle>Parcelas · {e.descricao}</DialogTitle>
        <DialogDescription>
          {formatarBRL(e.valor)} em {e.prazo}× de {formatarBRL(e.parcela)} a{" "}
          {formatarTaxa(e.taxaPercentual / 100)} a.m. (Tabela Price).
          {e.balao > 0 &&
            ` Balão de ${formatarBRL(e.balao)} (valor inicial), corrigido pela taxa e cobrado com a última parcela; o saldo inclui o balão corrigido até cada data.`}
          {e.contratacao &&
            ` Contratado em ${formatarData(e.contratacao)}: os juros da 1ª parcela são dos ${diasPrimeiroPeriodo(e.contratacao, e.primeiraParcela)} dias até o vencimento.`}
          {comData &&
            " O valor atual é quanto a parcela custa se paga hoje, com o desconto dos juros até o vencimento."}
        </DialogDescription>
      </DialogHeader>

      <div className="-mx-6 min-h-0 flex-1 overflow-auto px-6">
        <table className="w-full min-w-[720px] text-sm tabular-nums">
          <thead className="sticky top-0 z-10 bg-popover text-xs text-muted-foreground">
            <tr className="border-b text-right [&>th]:px-2 [&>th]:py-2 [&>th]:font-medium">
              {comData && (
                <th className="w-8">
                  <Checkbox
                    aria-label="Selecionar todas as parcelas em aberto"
                    checked={todas}
                    disabled={!emAberto.length}
                    onCheckedChange={(v) =>
                      setSelecionadas(
                        new Set(v ? emAberto.map((l) => l.numero) : []),
                      )
                    }
                  />
                </th>
              )}
              <th className="text-left">Nº</th>
              <th className="text-left">Vencimento</th>
              <th>Parcela</th>
              <th>Juros</th>
              <th>Amortização</th>
              <th>Saldo após pagar</th>
              <th>Valor atual</th>
              {comData && <th className="w-14 text-center">Paga</th>}
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
              <tr
                key={l.numero}
                ref={l.numero === proxima ? refProxima : undefined}
                onClick={(ev) => {
                  if (l.paga !== false) return;
                  // Clique na linha (fora da caixa) também seleciona.
                  if (
                    (ev.target as HTMLElement).closest(
                      "[data-slot=checkbox], [data-slot=switch]",
                    )
                  )
                    return;
                  alternar(l.numero, !selecionadas.has(l.numero), ev.shiftKey);
                }}
                className={cn(
                  "border-b text-right last:border-0 [&>td]:px-2 [&>td]:py-1.5",
                  l.paga && "text-muted-foreground",
                  l.numero === proxima && "bg-primary/10 font-medium",
                  l.paga === false &&
                    "cursor-pointer select-none hover:bg-muted/60",
                  selecionadas.has(l.numero) && "bg-primary/15",
                )}
              >
                {comData && (
                  <td>
                    {l.paga === false && (
                      <Checkbox
                        aria-label={`Selecionar ${nome(l)}`}
                        checked={selecionadas.has(l.numero)}
                        onCheckedChange={(v, det) =>
                          alternar(
                            l.numero,
                            v,
                            (det.event as MouseEvent | undefined)?.shiftKey ??
                              false,
                          )
                        }
                      />
                    )}
                  </td>
                )}
                <td className="text-left">
                  {l.balao ? (
                    <Badge variant="secondary">Balão</Badge>
                  ) : (
                    l.numero
                  )}
                </td>
                <td className="text-left">
                  {l.vencimento ? formatarData(l.vencimento) : "—"}
                  {l.paga === false && l.vencimento! < hoje ? (
                    <Badge variant="destructive" className="ml-2">
                      Atrasada
                    </Badge>
                  ) : (
                    l.numero === proxima && (
                      <Badge variant="outline" className="ml-2">
                        Próxima
                      </Badge>
                    )
                  )}
                </td>
                <td>{formatarBRL(l.parcela)}</td>
                <td>{formatarBRL(l.juros)}</td>
                <td>{formatarBRL(l.amortizacao)}</td>
                <td>{formatarBRL(Math.max(l.saldo, 0))}</td>
                <td>
                  {l.valorAtual !== null ? formatarBRL(l.valorAtual) : "—"}
                </td>
                {comData && (
                  <td className="text-center">
                    <Switch
                      size="sm"
                      aria-label={
                        l.balao ? "Balão pago" : `Parcela ${l.numero} paga`
                      }
                      title={
                        l.numero in marcacoes
                          ? "Marcada à mão"
                          : "Pela data (vencida = paga)"
                      }
                      checked={!!l.paga}
                      onCheckedChange={(v) => marcar([l.numero], v)}
                    />
                  </td>
                )}
              </tr>
            ))}
          </tbody>
          <tfoot className="sticky bottom-0 bg-popover text-xs font-medium">
            <tr className="border-t text-right [&>td]:px-2 [&>td]:py-2">
              <td className="text-left" colSpan={comData ? 3 : 2}>
                Total
              </td>
              <td>{formatarBRL(total((l) => l.parcela))}</td>
              <td>{formatarBRL(total((l) => l.juros))}</td>
              <td>{formatarBRL(total((l) => l.amortizacao))}</td>
              <td />
              <td>
                {emAberto.length
                  ? formatarBRL(total((l) => l.valorAtual ?? 0))
                  : "—"}
              </td>
              {comData && <td />}
            </tr>
          </tfoot>
        </table>
      </div>

      {escolhidas.length > 0 ? (
        <div className="grid grid-cols-2 items-center gap-x-6 gap-y-2 rounded-xl bg-primary/10 p-3 text-sm sm:flex sm:flex-wrap">
          <Resumo
            rotulo="No vencimento"
            valor={formatarBRL(noVencimento)}
            dica={
              escolhidas.length === 1
                ? "1 parcela selecionada"
                : `${escolhidas.length} parcelas selecionadas`
            }
          />
          <Resumo
            rotulo="Antecipando hoje"
            valor={formatarBRL(hojeVale)}
            dica="valor presente"
          />
          <Resumo
            rotulo="Diferença"
            valor={formatarBRL(noVencimento - hojeVale)}
            dica={`${((1 - hojeVale / noVencimento) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}% a menos`}
            destaque
          />
          <div className="col-span-2 flex flex-wrap justify-end gap-2 sm:ml-auto">
            <Button
              size="sm"
              onClick={() =>
                marcar(
                  escolhidas.map((l) => l.numero),
                  true,
                )
              }
            >
              Marcar como {escolhidas.length === 1 ? "paga" : "pagas"}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setSelecionadas(new Set())}
            >
              Limpar seleção
            </Button>
          </div>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">
          {comData
            ? emAberto.length
              ? `${emAberto.length} ${emAberto.length === 1 ? "parcela em aberto" : "parcelas em aberto"}: quitar hoje custa ${formatarBRL(total((l) => l.valorAtual ?? 0))}. Sem marcação, as parcelas vencidas contam como pagas; use “Paga” para marcar à mão.`
              : "Todas as parcelas pagas: empréstimo quitado."
            : "Informe o vencimento da 1ª parcela (em Editar) para ver as datas, as parcelas pagas e o valor atual de cada uma."}
          {comData &&
            emAberto.length > 0 &&
            " Selecione parcelas para simular a antecipação (Shift+clique seleciona um intervalo)."}
        </p>
      )}
    </>
  );
}

function Resumo({
  rotulo,
  valor,
  dica,
  destaque = false,
}: {
  rotulo: string;
  valor: string;
  dica: string;
  destaque?: boolean;
}) {
  return (
    <div className="grid">
      <span className="text-xs text-muted-foreground">{rotulo}</span>
      <span
        className={cn(
          "text-base font-medium tabular-nums",
          destaque && "text-lg font-semibold",
        )}
      >
        {valor}
      </span>
      <span className="text-xs text-muted-foreground">{dica}</span>
    </div>
  );
}
