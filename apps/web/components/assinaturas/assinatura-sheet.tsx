"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputMoeda } from "@/components/ui/input-moeda";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { excluirAssinatura, salvarAssinatura } from "@/lib/assinaturas/actions";
import { proximoVencimento } from "@financas/core/assinaturas/calculo";
import type { Assinatura, OpcaoCartao } from "@financas/core/assinaturas/tipos";
import { formatarData } from "@financas/core/datas";

/** `undefined` = fechado; `null` = nova assinatura. */
export type AssinaturaEmEdicao = Assinatura | null | undefined;

export function AssinaturaSheet({
  assinatura,
  cartoes,
  hoje,
  onClose,
}: {
  assinatura: AssinaturaEmEdicao;
  /** Cartões de crédito do Despezzas (vazio sem credenciais). */
  cartoes: OpcaoCartao[];
  hoje: string;
  onClose: () => void;
}) {
  return (
    <Sheet
      open={assinatura !== undefined}
      onOpenChange={(o) => !o && onClose()}
    >
      <SheetContent side="right" className="overflow-y-auto">
        {assinatura !== undefined && (
          <Formulario
            key={assinatura?.id ?? "nova"}
            assinatura={assinatura}
            cartoes={cartoes}
            hoje={hoje}
            onClose={onClose}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}

const SEM_CARTAO = "nenhum";

function Formulario({
  assinatura: a,
  cartoes,
  hoje,
  onClose,
}: {
  assinatura: Assinatura | null;
  cartoes: OpcaoCartao[];
  hoje: string;
  onClose: () => void;
}) {
  const [descricao, setDescricao] = useState(a?.descricao ?? "");
  const [valor, setValor] = useState<number | null>(a?.valor ?? null);
  const [diaTexto, setDiaTexto] = useState(a ? String(a.diaVencimento) : "");
  const [cartaoId, setCartaoId] = useState(a?.cartao?.id ?? SEM_CARTAO);
  const [nomeNaFatura, setNomeNaFatura] = useState(a?.nomeNaFatura ?? "");
  // O cartão salvo pode não estar mais na lista do Despezzas: continua como opção.
  const opcoesCartao: OpcaoCartao[] =
    a?.cartao && !cartoes.some((c) => c.id === a.cartao!.id)
      ? [...cartoes, { ...a.cartao, banco: null }]
      : cartoes;
  const itensCartao: Record<string, string> = {
    [SEM_CARTAO]: "Nenhum",
    ...Object.fromEntries(
      opcoesCartao.map((c) => [
        c.id,
        c.banco ? `${c.nome} · ${c.banco}` : c.nome,
      ]),
    ),
  };
  const [pendente, startTransition] = useTransition();

  const dia = /^\d{1,2}$/.test(diaTexto) ? Number(diaTexto) : null;
  const diaOk = dia !== null && dia >= 1 && dia <= 31;

  function salvar(ev: React.FormEvent) {
    ev.preventDefault();
    if (!descricao.trim()) return void toast.error("Informe a descrição");
    if (!valor) return void toast.error("Informe o valor mensal");
    if (!diaOk)
      return void toast.error("Informe o dia do vencimento (de 1 a 31)");
    startTransition(async () => {
      const r = await salvarAssinatura({
        id: a?.id,
        descricao,
        valor,
        diaVencimento: dia,
        cartaoId: cartaoId === SEM_CARTAO ? null : cartaoId,
        nomeNaFatura,
      });
      if (!r.ok) return void toast.error(r.erro);
      toast.success(a ? "Assinatura atualizada" : "Assinatura cadastrada");
      onClose();
    });
  }

  function excluir() {
    if (!a || !confirm(`Excluir a assinatura "${a.descricao}"?`)) return;
    startTransition(async () => {
      const r = await excluirAssinatura(a.id);
      if (!r.ok) return void toast.error(r.erro);
      toast.success("Assinatura excluída");
      onClose();
    });
  }

  return (
    <form onSubmit={salvar} className="flex min-h-full flex-col">
      <SheetHeader>
        <SheetTitle>{a ? "Editar assinatura" : "Nova assinatura"}</SheetTitle>
        <SheetDescription>
          Serviço cobrado todo mês, como streaming, música ou armazenamento.
        </SheetDescription>
      </SheetHeader>
      <div className="flex flex-col gap-4 px-4">
        <div className="grid gap-2">
          <Label htmlFor="ass-descricao">Descrição</Label>
          <Input
            id="ass-descricao"
            value={descricao}
            onChange={(ev) => setDescricao(ev.target.value)}
            placeholder="Ex.: Streaming de vídeo"
            required
            maxLength={150}
            autoFocus
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="ass-valor">Valor mensal</Label>
            <InputMoeda id="ass-valor" value={valor} onValueChange={setValor} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="ass-dia">Dia do vencimento</Label>
            <Input
              id="ass-dia"
              type="number"
              inputMode="numeric"
              min={1}
              max={31}
              value={diaTexto}
              onChange={(ev) => setDiaTexto(ev.target.value)}
              placeholder="Ex.: 10"
            />
          </div>
          <p className="text-xs text-muted-foreground sm:col-span-2">
            {diaOk
              ? `Próximo vencimento: ${formatarData(proximoVencimento(dia, hoje))}.${
                  dia > 28
                    ? " Nos meses sem esse dia, vence no último dia do mês."
                    : ""
                }`
              : "Dia do mês em que a cobrança vence (de 1 a 31)."}
          </p>
        </div>
        {opcoesCartao.length > 0 && (
          <div className="grid gap-2">
            <Label htmlFor="ass-cartao">Cartão da cobrança</Label>
            <Select
              items={itensCartao}
              value={cartaoId}
              onValueChange={(v) => setCartaoId(String(v ?? SEM_CARTAO))}
            >
              <SelectTrigger id="ass-cartao" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(itensCartao).map(([id, nome]) => (
                  <SelectItem key={id} value={id}>
                    {nome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              {cartaoId === SEM_CARTAO
                ? "Opcional. Cartões de crédito do Despezzas."
                : "Ao lançar nos lançamentos, entra como pagamento no cartão."}
            </p>
          </div>
        )}
        <div className="grid gap-2">
          <Label htmlFor="ass-nome-fatura">Nome na fatura</Label>
          <Input
            id="ass-nome-fatura"
            value={nomeNaFatura}
            onChange={(ev) => setNomeNaFatura(ev.target.value)}
            placeholder="Ex.: PG*SERVICO"
            maxLength={120}
          />
          <p className="text-xs text-muted-foreground">
            Opcional. Trecho do título da cobrança no cartão, para avisar quando
            ela vier com outro valor. Sem ele, o app reconhece pelo histórico.
          </p>
        </div>
      </div>
      <SheetFooter>
        <Button type="submit" disabled={pendente}>
          Salvar
        </Button>
        {a && (
          <Button
            type="button"
            variant="destructive"
            disabled={pendente}
            onClick={excluir}
          >
            Excluir assinatura
          </Button>
        )}
      </SheetFooter>
    </form>
  );
}
