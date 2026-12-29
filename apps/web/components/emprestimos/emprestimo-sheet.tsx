"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputMoeda } from "@/components/ui/input-moeda";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { excluirEmprestimo, salvarEmprestimo } from "@/lib/emprestimos/actions";
import {
  formatarTaxa,
  lerPercentual,
  diasPrimeiroPeriodo,
  parcelaPrice,
  taxaImplicita,
  valorBalao,
} from "@financas/core/emprestimos/calculo";
import type { Emprestimo } from "@financas/core/emprestimos/tipos";
import { formatarBRL } from "@financas/core/format";

/** `undefined` = fechado; `null` = novo empréstimo. */
export type EmprestimoEmEdicao = Emprestimo | null | undefined;

export function EmprestimoSheet({
  emprestimo,
  onClose,
}: {
  emprestimo: EmprestimoEmEdicao;
  onClose: () => void;
}) {
  return (
    <Sheet
      open={emprestimo !== undefined}
      onOpenChange={(o) => !o && onClose()}
    >
      <SheetContent side="right" className="overflow-y-auto">
        {emprestimo !== undefined && (
          <Formulario
            key={emprestimo?.id ?? "novo"}
            emprestimo={emprestimo}
            onClose={onClose}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}

const formatarPercentualInput = (v: number) =>
  String(Math.round(v * 10_000) / 10_000).replace(".", ",");

function Formulario({
  emprestimo: e,
  onClose,
}: {
  emprestimo: Emprestimo | null;
  onClose: () => void;
}) {
  const [descricao, setDescricao] = useState(e?.descricao ?? "");
  const [valor, setValor] = useState<number | null>(e?.valor ?? null);
  const [taxaTexto, setTaxaTexto] = useState(
    e ? formatarPercentualInput(e.taxaPercentual) : "",
  );
  const [parcela, setParcela] = useState<number | null>(e?.parcela ?? null);
  const [prazoTexto, setPrazoTexto] = useState(e ? String(e.prazo) : "");
  const [primeira, setPrimeira] = useState(e?.primeiraParcela ?? "");
  const [contratacao, setContratacao] = useState(e?.contratacao ?? "");
  const [balao, setBalao] = useState<number | null>(e?.balao || null);
  const [pendente, startTransition] = useTransition();

  const taxa = lerPercentual(taxaTexto);
  const prazo = /^\d+$/.test(prazoTexto) ? Number(prazoTexto) : null;
  const datasOk = !!contratacao && !!primeira && contratacao < primeira;
  // Dias até a 1ª parcela: os juros desse período são pro rata dia.
  const dias1 = datasOk ? diasPrimeiroPeriodo(contratacao, primeira) : 30;

  // O balão sai do valor que as parcelas pagam.
  const balaoOk = !balao || (!!valor && balao < valor);
  const financiado = valor && balaoOk ? valor - (balao ?? 0) : null;

  // Conferência pela Tabela Price: a parcela que a taxa daria e a taxa que a parcela dá.
  const parcelaCalculada =
    financiado && prazo && taxa !== null
      ? parcelaPrice(financiado, taxa / 100, prazo, dias1)
      : null;
  const taxaCalculada =
    financiado && prazo && parcela
      ? taxaImplicita(financiado, parcela, prazo, dias1)
      : null;
  // Valor do balão na última parcela, pela taxa informada ou calculada.
  const taxaDoBalao = taxa !== null ? taxa / 100 : taxaCalculada;
  const balaoFinal =
    balao && balaoOk && prazo && taxaDoBalao !== null
      ? valorBalao(balao, taxaDoBalao, prazo, dias1)
      : null;
  const confere =
    parcela !== null &&
    parcelaCalculada !== null &&
    Math.abs(parcelaCalculada - parcela) < 0.01 * parcela;

  function salvar(ev: React.FormEvent) {
    ev.preventDefault();
    if (!valor) return void toast.error("Informe o valor contratado");
    if (!prazo) return void toast.error("Informe o prazo em meses");
    if (taxaTexto.trim() && taxa === null)
      return void toast.error("Taxa mensal inválida (ex.: 1,99)");
    if (!balaoOk)
      return void toast.error("O balão deve ser menor que o valor contratado");
    if (taxa === null && !parcela)
      return void toast.error("Informe a taxa mensal ou o valor da parcela");
    if (contratacao && !primeira)
      return void toast.error("Informe também o vencimento da 1ª parcela");
    if (contratacao && primeira && !datasOk)
      return void toast.error(
        "A contratação deve ser antes do vencimento da 1ª parcela",
      );
    startTransition(async () => {
      const r = await salvarEmprestimo({
        id: e?.id,
        descricao,
        valor,
        taxaPercentual: taxa,
        parcela: parcela || null,
        prazo,
        primeiraParcela: primeira || null,
        contratacao: contratacao || null,
        balao: balao ?? 0,
      });
      if (!r.ok) return void toast.error(r.erro);
      toast.success(e ? "Empréstimo atualizado" : "Empréstimo cadastrado");
      onClose();
    });
  }

  function excluir() {
    if (!e || !confirm(`Excluir o empréstimo "${e.descricao}"?`)) return;
    startTransition(async () => {
      const r = await excluirEmprestimo(e.id);
      if (!r.ok) return void toast.error(r.erro);
      toast.success("Empréstimo excluído");
      onClose();
    });
  }

  return (
    <form onSubmit={salvar} className="flex min-h-full flex-col">
      <SheetHeader>
        <SheetTitle>{e ? "Editar empréstimo" : "Novo empréstimo"}</SheetTitle>
        <SheetDescription>
          Informe os dados do contrato. Parcelas iguais (Tabela Price): deixe a
          taxa ou a parcela em branco para calcular.
        </SheetDescription>
      </SheetHeader>
      <div className="flex flex-col gap-4 px-4">
        <div className="grid gap-2">
          <Label htmlFor="emp-descricao">Descrição</Label>
          <Input
            id="emp-descricao"
            value={descricao}
            onChange={(ev) => setDescricao(ev.target.value)}
            placeholder="Ex.: Consignado Banco X"
            required
            maxLength={150}
            autoFocus
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="emp-contratacao">Data da contratação</Label>
            <Input
              id="emp-contratacao"
              type="date"
              value={contratacao}
              onChange={(ev) => setContratacao(ev.target.value)}
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="emp-primeira">1º vencimento</Label>
            <Input
              id="emp-primeira"
              type="date"
              value={primeira}
              onChange={(ev) => setPrimeira(ev.target.value)}
            />
          </div>
          <p className="text-xs text-muted-foreground sm:col-span-2">
            {datasOk
              ? `${dias1} dias entre a contratação e a 1ª parcela: os juros dela são desse período (pro rata dia); os das demais, de um mês.`
              : contratacao && primeira
                ? "A contratação deve ser antes do vencimento da 1ª parcela."
                : "Opcionais. A contratação define os juros até a 1ª parcela (sem ela, conta um mês). Com o vencimento, as demais vencem no mesmo dia dos meses seguintes e as já vencidas contam como pagas."}
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="emp-valor">Valor contratado</Label>
            <InputMoeda id="emp-valor" value={valor} onValueChange={setValor} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="emp-taxa">Taxa mensal (%)</Label>
            <Input
              id="emp-taxa"
              inputMode="decimal"
              value={taxaTexto}
              onChange={(ev) => setTaxaTexto(ev.target.value)}
              placeholder="Calculada se vazia"
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="emp-parcela">Valor da parcela</Label>
            <InputMoeda
              id="emp-parcela"
              value={parcela}
              onValueChange={setParcela}
              placeholder="Calculada se vazia"
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="emp-prazo">Prazo (meses)</Label>
            <Input
              id="emp-prazo"
              type="number"
              inputMode="numeric"
              min={1}
              max={600}
              value={prazoTexto}
              onChange={(ev) => setPrazoTexto(ev.target.value)}
              placeholder="Ex.: 48"
            />
          </div>
          <div className="grid gap-2 sm:col-span-2">
            <Label htmlFor="emp-balao">Parcela balão (valor inicial)</Label>
            <InputMoeda
              id="emp-balao"
              value={balao}
              onValueChange={setBalao}
              placeholder="Opcional"
            />
            <p className="text-xs text-muted-foreground">
              {!balao
                ? "Parte do valor contratado cobrada junto com a última parcela, corrigida pela taxa do contrato. As parcelas pagam só o restante."
                : !balaoOk
                  ? "O balão deve ser menor que o valor contratado."
                  : `As parcelas pagam ${formatarBRL(financiado ?? 0)}; o balão${
                      balaoFinal !== null
                        ? ` vence com a última parcela valendo ${formatarBRL(balaoFinal)}`
                        : " é corrigido pela taxa até a última parcela"
                    }.`}
            </p>
          </div>
        </div>

        {financiado && prazo && (taxa === null) !== !parcela ? (
          <p className="rounded-xl bg-muted/60 p-3 text-xs text-muted-foreground">
            {taxa === null
              ? taxaCalculada !== null
                ? `A taxa será calculada: ${formatarTaxa(taxaCalculada)} a.m.`
                : "As parcelas não pagam o valor contratado: confira a parcela e o prazo."
              : `A parcela será calculada: ${formatarBRL(parcelaCalculada ?? 0)}.`}
          </p>
        ) : (
          (parcelaCalculada !== null || taxaCalculada !== null) && (
            <div className="grid gap-1 rounded-xl bg-muted/60 p-3 text-xs text-muted-foreground">
              {confere ? (
                <span>A parcela confere com a taxa e o prazo informados.</span>
              ) : (
                <>
                  {parcelaCalculada !== null && (
                    <span className="flex items-center justify-between gap-2">
                      Com {formatarTaxa((taxa ?? 0) / 100)} a.m., a parcela
                      seria {formatarBRL(parcelaCalculada)}
                      <Button
                        type="button"
                        variant="link"
                        size="sm"
                        className="h-auto p-0 text-xs"
                        onClick={() =>
                          setParcela(Math.round(parcelaCalculada * 100) / 100)
                        }
                      >
                        Usar
                      </Button>
                    </span>
                  )}
                  {taxaCalculada !== null && (
                    <span className="flex items-center justify-between gap-2">
                      Com essa parcela, a taxa seria{" "}
                      {formatarTaxa(taxaCalculada)} a.m.
                      <Button
                        type="button"
                        variant="link"
                        size="sm"
                        className="h-auto p-0 text-xs"
                        onClick={() =>
                          setTaxaTexto(
                            formatarPercentualInput(taxaCalculada * 100),
                          )
                        }
                      >
                        Usar
                      </Button>
                    </span>
                  )}
                </>
              )}
            </div>
          )
        )}
      </div>
      <SheetFooter>
        <Button type="submit" disabled={pendente}>
          Salvar
        </Button>
        {e && (
          <Button
            type="button"
            variant="destructive"
            disabled={pendente}
            onClick={excluir}
          >
            Excluir empréstimo
          </Button>
        )}
      </SheetFooter>
    </form>
  );
}
