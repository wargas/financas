"use client";

import Link from "next/link";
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
import type { OpcaoCartao } from "@/lib/assinaturas/tipos";
import { formatarCompetencia } from "@/lib/datas";
import { formatarBRL } from "@/lib/format";
import {
  excluirCompraParcelada,
  salvarCompraParcelada,
} from "@/lib/parceladas/actions";
import { resumoNoMes } from "@/lib/parceladas/calculo";
import { MAX_PARCELAS, type CompraParcelada } from "@/lib/parceladas/tipos";
import { MESES } from "@/lib/planejamento/tipos";

/** `undefined` = fechado; `null` = nova compra. */
export type CompraEmEdicao = CompraParcelada | null | undefined;

export function CompraSheet({
  compra,
  cartoes,
  hoje,
  onClose,
}: {
  compra: CompraEmEdicao;
  /** Cartões de crédito do Despezzas (vazio sem credenciais). */
  cartoes: OpcaoCartao[];
  hoje: string;
  onClose: () => void;
}) {
  return (
    <Sheet open={compra !== undefined} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="overflow-y-auto">
        {compra !== undefined && (
          <Formulario
            key={compra?.id ?? "nova"}
            compra={compra}
            cartoes={cartoes}
            hoje={hoje}
            onClose={onClose}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}

const ITENS_MES = Object.fromEntries(
  MESES.map((m, i) => [String(i + 1).padStart(2, "0"), m]),
);

function Formulario({
  compra: c,
  cartoes,
  hoje,
  onClose,
}: {
  compra: CompraParcelada | null;
  cartoes: OpcaoCartao[];
  hoje: string;
  onClose: () => void;
}) {
  const mesAtual = hoje.slice(0, 7);
  const [descricao, setDescricao] = useState(c?.descricao ?? "");
  const [valor, setValor] = useState<number | null>(c?.valorParcela ?? null);
  const [qtdTexto, setQtdTexto] = useState(c ? String(c.quantidade) : "");
  const [primeira, setPrimeira] = useState(c?.primeiraParcela ?? mesAtual);
  const [cartaoId, setCartaoId] = useState(
    c?.cartao.id ?? (cartoes.length === 1 ? cartoes[0].id : ""),
  );
  const [pendente, startTransition] = useTransition();

  // O cartão salvo pode não estar mais na lista do Despezzas: continua como opção.
  const opcoesCartao: OpcaoCartao[] =
    c && !cartoes.some((x) => x.id === c.cartao.id)
      ? [...cartoes, { ...c.cartao, banco: null }]
      : cartoes;
  const itensCartao = Object.fromEntries(
    opcoesCartao.map((x) => [
      x.id,
      x.banco ? `${x.nome} · ${x.banco}` : x.nome,
    ]),
  );

  // Anos de 5 atrás a 2 à frente, sempre incluindo o ano já salvo.
  const anoAtual = Number(mesAtual.slice(0, 4));
  const anoPrimeira = Number(primeira.slice(0, 4));
  const anos = [
    ...new Set([
      anoPrimeira,
      ...Array.from({ length: 8 }, (_, i) => anoAtual - 5 + i),
    ]),
  ].sort((a, b) => a - b);
  const itensAno = Object.fromEntries(anos.map((a) => [String(a), String(a)]));

  const qtd = /^\d{1,3}$/.test(qtdTexto) ? Number(qtdTexto) : null;
  const qtdOk = qtd !== null && qtd >= 2 && qtd <= MAX_PARCELAS;

  function salvar(ev: React.FormEvent) {
    ev.preventDefault();
    if (!descricao.trim()) return void toast.error("Informe a descrição");
    if (!valor) return void toast.error("Informe o valor da parcela");
    if (!qtdOk)
      return void toast.error(
        `Informe a quantidade de parcelas (de 2 a ${MAX_PARCELAS})`,
      );
    if (!cartaoId) return void toast.error("Escolha o cartão");
    startTransition(async () => {
      const r = await salvarCompraParcelada({
        id: c?.id,
        descricao,
        valorParcela: valor,
        quantidade: qtd,
        primeiraParcela: primeira,
        cartaoId,
      });
      if (!r.ok) return void toast.error(r.erro);
      toast.success(c ? "Compra atualizada" : "Compra cadastrada");
      onClose();
    });
  }

  function excluir() {
    if (!c || !confirm(`Excluir a compra "${c.descricao}"?`)) return;
    startTransition(async () => {
      const r = await excluirCompraParcelada(c.id);
      if (!r.ok) return void toast.error(r.erro);
      toast.success("Compra excluída");
      onClose();
    });
  }

  let resumo = "Mês da fatura em que cai a 1ª parcela.";
  if (qtdOk) {
    const { restantes, fim, parcelas } = resumoNoMes(
      primeira,
      qtd,
      c?.ajustes ?? {},
      mesAtual,
      // Marcas de parcelas que deixariam de existir não contam.
      (c?.marcadas ?? []).filter((n) => n <= qtd),
    );
    const movidas = parcelas.filter((p) => p.deslocamento).length;
    resumo = `Última parcela em ${formatarCompetencia(fim)}.`;
    if (valor)
      resumo += ` Total da compra: ${formatarBRL(valor * qtd)}${
        restantes > 0 && restantes < qtd
          ? `; faltam ${restantes} (${formatarBRL(valor * restantes)})`
          : ""
      }.`;
    if (movidas)
      resumo += ` ${movidas} ${movidas === 1 ? "parcela movida" : "parcelas movidas"} de mês acompanham a mudança.`;
  }

  return (
    <form onSubmit={salvar} className="flex min-h-full flex-col">
      <SheetHeader>
        <SheetTitle>
          {c ? "Editar compra parcelada" : "Nova compra parcelada"}
        </SheetTitle>
        <SheetDescription>
          Compra no cartão de crédito dividida em parcelas mensais.
        </SheetDescription>
      </SheetHeader>
      <div className="flex flex-col gap-4 px-4">
        <div className="grid gap-2">
          <Label htmlFor="parc-descricao">Descrição</Label>
          <Input
            id="parc-descricao"
            value={descricao}
            onChange={(ev) => setDescricao(ev.target.value)}
            placeholder="Ex.: Notebook"
            required
            maxLength={150}
            autoFocus
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-2">
            <Label htmlFor="parc-valor">Valor da parcela</Label>
            <InputMoeda
              id="parc-valor"
              value={valor}
              onValueChange={setValor}
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="parc-qtd">Quantidade</Label>
            <Input
              id="parc-qtd"
              type="number"
              inputMode="numeric"
              min={2}
              max={MAX_PARCELAS}
              value={qtdTexto}
              onChange={(ev) => setQtdTexto(ev.target.value)}
              placeholder="Ex.: 10"
            />
          </div>
        </div>
        <div className="grid gap-2">
          <Label>Primeira parcela</Label>
          <div className="grid grid-cols-2 gap-3">
            <Select
              items={ITENS_MES}
              value={primeira.slice(5, 7)}
              onValueChange={(v) =>
                v && setPrimeira(`${primeira.slice(0, 4)}-${v}`)
              }
            >
              <SelectTrigger
                className="w-full"
                aria-label="Mês da primeira parcela"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(ITENS_MES).map(([v, nome]) => (
                  <SelectItem key={v} value={v}>
                    {nome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              items={itensAno}
              value={primeira.slice(0, 4)}
              onValueChange={(v) =>
                v && setPrimeira(`${v}-${primeira.slice(5, 7)}`)
              }
            >
              <SelectTrigger
                className="w-full"
                aria-label="Ano da primeira parcela"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {anos.map((a) => (
                  <SelectItem key={a} value={String(a)}>
                    {a}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <p className="text-xs text-muted-foreground">{resumo}</p>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="parc-cartao">Cartão</Label>
          {opcoesCartao.length > 0 ? (
            <Select
              items={itensCartao}
              value={cartaoId || null}
              onValueChange={(v) => setCartaoId(String(v ?? ""))}
            >
              <SelectTrigger id="parc-cartao" className="w-full">
                <SelectValue placeholder="Escolha o cartão" />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(itensCartao).map(([id, nome]) => (
                  <SelectItem key={id} value={id}>
                    {nome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <p className="text-sm text-muted-foreground">
              Nenhum cartão do Despezzas disponível. Confira as credenciais em{" "}
              <Link href="/configuracoes" className="underline">
                Configurações
              </Link>
              .
            </p>
          )}
        </div>
      </div>
      <SheetFooter>
        <Button type="submit" disabled={pendente || !opcoesCartao.length}>
          Salvar
        </Button>
        {c && (
          <Button
            type="button"
            variant="destructive"
            disabled={pendente}
            onClick={excluir}
          >
            Excluir compra
          </Button>
        )}
      </SheetFooter>
    </form>
  );
}
