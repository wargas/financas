"use client";

import { useState, useTransition } from "react";
import { CreditCard, Layers, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { OpcaoCartao } from "@/lib/assinaturas/tipos";
import { formatarCompetencia, nomeMes, lerMes } from "@/lib/datas";
import { formatarBRL } from "@/lib/format";
import { excluirCompraParcelada } from "@/lib/parceladas/actions";
import {
  situacaoNoMes,
  ultimaParcela,
  type SituacaoParcelada,
} from "@/lib/parceladas/calculo";
import type { CompraParcelada } from "@/lib/parceladas/tipos";
import { cn } from "@/lib/utils";
import { CompraSheet, type CompraEmEdicao } from "./compra-sheet";

type Filtro = "ativas" | "finalizadas" | "todas";

const TODOS_CARTOES = "todos";

function rotuloSituacao(s: SituacaoParcelada, quantidade: number) {
  if (s.tipo === "em_andamento") return `Parcela ${s.atual} de ${quantidade}`;
  if (s.tipo === "finalizada") return `${quantidade}x · paga`;
  return s.meses === 1 ? "Começa mês que vem" : `Começa em ${s.meses} meses`;
}

export function ParceladasView({
  compras,
  cartoes,
  hoje,
}: {
  compras: CompraParcelada[];
  /** Cartões de crédito do Despezzas (vazio sem credenciais). */
  cartoes: OpcaoCartao[];
  /** "YYYY-MM-DD" */
  hoje: string;
}) {
  const [editando, setEditando] = useState<CompraEmEdicao>(undefined);
  const [filtro, setFiltro] = useState<Filtro>("ativas");
  const [pendente, startTransition] = useTransition();
  const [cartaoFiltro, setCartaoFiltro] = useState(TODOS_CARTOES);
  const mesAtual = hoje.slice(0, 7);

  // Cartões que têm compras (o nome vem da própria compra).
  const cartoesDasCompras = [
    ...new Map(compras.map((c) => [c.cartao.id, c.cartao.nome])),
  ].sort((a, b) => a[1].localeCompare(b[1]));
  const itensCartao: Record<string, string> = {
    [TODOS_CARTOES]: "Todos os cartões",
    ...Object.fromEntries(cartoesDasCompras),
  };
  // O cartão escolhido pode ter ficado sem compras (ex.: a última foi excluída).
  const cartaoAtivo = cartoesDasCompras.some(([id]) => id === cartaoFiltro)
    ? cartaoFiltro
    : TODOS_CARTOES;

  // Pela ordem de término: a que acaba primeiro fica no topo.
  const todas = compras
    .filter((c) => cartaoAtivo === TODOS_CARTOES || c.cartao.id === cartaoAtivo)
    .map((c) => ({
      c,
      ultima: ultimaParcela(c.primeiraParcela, c.quantidade),
      ...situacaoNoMes(c.primeiraParcela, c.quantidade, mesAtual),
    }))
    .sort(
      (x, y) =>
        x.ultima.localeCompare(y.ultima) ||
        x.c.descricao.localeCompare(y.c.descricao),
    );
  const ativas = todas.filter((x) => x.situacao.tipo !== "finalizada");
  const finalizadas = todas.filter((x) => x.situacao.tipo === "finalizada");
  const lista =
    filtro === "ativas"
      ? ativas
      : filtro === "finalizadas"
        ? finalizadas
        : todas;

  const doMes = ativas.filter((x) => x.situacao.tipo === "em_andamento");
  const totalMes = doMes.reduce((s, x) => s + x.c.valorParcela, 0);
  const restante = ativas.reduce(
    (s, x) => s + x.restantes * x.c.valorParcela,
    0,
  );
  const fim = ativas.at(-1)?.ultima;

  function excluir(c: CompraParcelada) {
    if (!confirm(`Excluir a compra "${c.descricao}"?`)) return;
    startTransition(async () => {
      const r = await excluirCompraParcelada(c.id);
      if (!r.ok) return void toast.error(r.erro);
      toast.success("Compra excluída");
    });
  }

  const sheet = (
    <CompraSheet
      compra={editando}
      cartoes={cartoes}
      hoje={hoje}
      onClose={() => setEditando(undefined)}
    />
  );

  if (!compras.length) {
    return (
      <>
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed p-10 text-center">
          <Layers className="size-8 text-muted-foreground" />
          <div>
            <p className="font-medium">Nenhuma compra parcelada cadastrada</p>
            <p className="text-sm text-muted-foreground">
              Cadastre cada compra com o valor e a quantidade de parcelas, o mês
              da primeira e o cartão.
            </p>
          </div>
          <Button onClick={() => setEditando(null)}>
            <Plus /> Nova compra parcelada
          </Button>
        </div>
        {sheet}
      </>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {cartoesDasCompras.length > 1 ? (
          <Select
            items={itensCartao}
            value={cartaoAtivo}
            onValueChange={(v) => setCartaoFiltro(String(v ?? TODOS_CARTOES))}
          >
            <SelectTrigger
              className="w-full sm:w-64"
              aria-label="Filtrar por cartão"
            >
              <CreditCard aria-hidden />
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
        ) : (
          <span />
        )}
        <Button onClick={() => setEditando(null)}>
          <Plus /> Nova compra parcelada
        </Button>
      </div>

      <section className="grid gap-4 sm:grid-cols-3">
        {(
          [
            [
              `Parcelas de ${nomeMes(lerMes(mesAtual)).split(" ")[0].toLowerCase()}`,
              formatarBRL(totalMes),
              `${doMes.length} ${doMes.length === 1 ? "parcela" : "parcelas"} na fatura deste mês`,
            ],
            [
              "Restante a pagar",
              formatarBRL(restante),
              "Inclui as parcelas deste mês",
            ],
            [
              "Em andamento",
              String(ativas.length),
              fim
                ? `A última termina em ${formatarCompetencia(fim)}`
                : "Nenhuma",
            ],
          ] as const
        ).map(([titulo, valor, detalhe]) => (
          <Card key={titulo} size="sm">
            <CardHeader>
              <CardDescription>{titulo}</CardDescription>
              <CardTitle className="text-2xl tabular-nums">{valor}</CardTitle>
            </CardHeader>
            <CardContent
              className="truncate text-xs text-muted-foreground"
              title={detalhe}
            >
              {detalhe}
            </CardContent>
          </Card>
        ))}
      </section>

      <Card>
        <CardHeader className="flex flex-wrap items-start justify-between gap-3">
          <div className="grid gap-1">
            <CardTitle>Compras</CardTitle>
            <CardDescription>Pela ordem de término.</CardDescription>
          </div>
          <Tabs value={filtro} onValueChange={(v) => setFiltro(v as Filtro)}>
            <TabsList>
              <TabsTrigger value="ativas">Em andamento</TabsTrigger>
              <TabsTrigger value="finalizadas">Finalizadas</TabsTrigger>
              <TabsTrigger value="todas">Todas</TabsTrigger>
            </TabsList>
          </Tabs>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Descrição</TableHead>
                <TableHead className="hidden sm:table-cell">Parcela</TableHead>
                <TableHead className="hidden md:table-cell">Período</TableHead>
                <TableHead className="text-right">Valor</TableHead>
                <TableHead className="hidden text-right sm:table-cell">
                  Restante
                </TableHead>
                <TableHead className="w-10 sm:w-20">
                  <span className="sr-only">Ações</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {!lista.length && (
                <TableRow>
                  <TableCell
                    colSpan={6}
                    className="py-8 text-center text-muted-foreground"
                  >
                    {filtro === "finalizadas"
                      ? "Nenhuma compra finalizada."
                      : "Nenhuma compra em andamento."}
                  </TableCell>
                </TableRow>
              )}
              {lista.map(({ c, ultima, situacao, pagas, restantes }) => {
                const periodo = `${formatarCompetencia(c.primeiraParcela)} – ${formatarCompetencia(ultima)}`;
                return (
                  <TableRow
                    key={c.id}
                    className={cn(
                      "cursor-pointer",
                      situacao.tipo === "finalizada" && "text-muted-foreground",
                    )}
                    onClick={() => setEditando(c)}
                  >
                    <TableCell className="w-full max-w-0">
                      <div className="truncate font-medium" title={c.descricao}>
                        {c.descricao}
                      </div>
                      <div className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
                        <CreditCard className="size-3.5 shrink-0" aria-hidden />
                        <span className="truncate" title={c.cartao.nome}>
                          {c.cartao.nome}
                        </span>
                      </div>
                      <div className="text-xs text-muted-foreground tabular-nums md:hidden">
                        {periodo}
                      </div>
                      {/* No celular a coluna da parcela some: a situação vem aqui. */}
                      <div className="text-xs text-muted-foreground tabular-nums sm:hidden">
                        {rotuloSituacao(situacao, c.quantidade)}
                      </div>
                    </TableCell>
                    <TableCell className="hidden whitespace-nowrap tabular-nums sm:table-cell">
                      {situacao.tipo === "em_andamento" ? (
                        <div className="grid w-20 gap-1">
                          <span>
                            {situacao.atual}/{c.quantidade}
                          </span>
                          <div
                            className="h-1.5 overflow-hidden rounded-full bg-muted"
                            role="progressbar"
                            aria-label={`${pagas} de ${c.quantidade} parcelas pagas`}
                            aria-valuemin={0}
                            aria-valuemax={c.quantidade}
                            aria-valuenow={pagas}
                          >
                            <div
                              className="h-full rounded-full bg-primary"
                              style={{
                                width: `${(situacao.atual / c.quantidade) * 100}%`,
                              }}
                            />
                          </div>
                        </div>
                      ) : situacao.tipo === "a_comecar" ? (
                        <Badge variant="secondary">
                          {situacao.meses === 1
                            ? "começa mês que vem"
                            : `começa em ${situacao.meses} meses`}
                        </Badge>
                      ) : (
                        <span>{c.quantidade}x · paga</span>
                      )}
                    </TableCell>
                    <TableCell className="hidden whitespace-nowrap tabular-nums md:table-cell">
                      {periodo}
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap tabular-nums">
                      {formatarBRL(c.valorParcela)}
                      <div className="text-xs text-muted-foreground">
                        total {formatarBRL(c.valorParcela * c.quantidade)}
                      </div>
                    </TableCell>
                    <TableCell className="hidden text-right whitespace-nowrap tabular-nums sm:table-cell">
                      {restantes
                        ? formatarBRL(c.valorParcela * restantes)
                        : "—"}
                      {restantes > 0 && (
                        <div className="text-xs text-muted-foreground">
                          {restantes} {restantes === 1 ? "parcela" : "parcelas"}
                        </div>
                      )}
                    </TableCell>
                    <TableCell onClick={(ev) => ev.stopPropagation()}>
                      <div className="flex justify-end gap-1">
                        {/* No celular, tocar na linha já edita. */}
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          className="hidden sm:inline-flex"
                          aria-label={`Editar ${c.descricao}`}
                          onClick={() => setEditando(c)}
                        >
                          <Pencil />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Excluir ${c.descricao}`}
                          disabled={pendente}
                          onClick={() => excluir(c)}
                        >
                          <Trash2 />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
            {lista.length > 0 && filtro !== "finalizadas" && (
              <TableFooter>
                <TableRow>
                  <TableCell>Total deste mês</TableCell>
                  <TableCell className="hidden sm:table-cell" />
                  <TableCell className="hidden md:table-cell" />
                  <TableCell className="text-right tabular-nums">
                    {formatarBRL(
                      lista
                        .filter((x) => x.situacao.tipo === "em_andamento")
                        .reduce((s, x) => s + x.c.valorParcela, 0),
                    )}
                  </TableCell>
                  <TableCell className="hidden text-right tabular-nums sm:table-cell">
                    {formatarBRL(
                      lista.reduce(
                        (s, x) => s + x.restantes * x.c.valorParcela,
                        0,
                      ),
                    )}
                  </TableCell>
                  <TableCell />
                </TableRow>
              </TableFooter>
            )}
          </Table>
        </CardContent>
      </Card>
      {sheet}
    </div>
  );
}
