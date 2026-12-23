"use client";

import { useState, useTransition } from "react";
import {
  CreditCard,
  EllipsisVertical,
  Layers,
  CircleCheck,
  ListOrdered,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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
import {
  excluirCompraParcelada,
  marcarParcelaPaga,
} from "@/lib/parceladas/actions";
import {
  resumoNoMes,
  rotuloParcelas,
  type SituacaoParcelada,
} from "@/lib/parceladas/calculo";
import type { CompraParcelada } from "@/lib/parceladas/tipos";
import { cn } from "@/lib/utils";
import { CompraSheet, type CompraEmEdicao } from "./compra-sheet";
import { ParcelasDialog } from "./parcelas-dialog";
import { ParcelasPorMes } from "./parcelas-por-mes";

type Filtro = "ativas" | "finalizadas" | "todas";
type Visao = "lista" | "grafico";

const TODOS_CARTOES = "todos";

function rotuloSituacao(
  s: SituacaoParcelada,
  pagas: number,
  quantidade: number,
) {
  if (s.tipo === "em_andamento") {
    const r = rotuloParcelas(s.noMes, pagas, quantidade);
    return s.noMes.length
      ? `${s.noMes.length === 1 ? "Parcela" : "Parcelas"} ${r}`
      : r;
  }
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
  const [visao, setVisao] = useState<Visao>("lista");
  const [pendente, startTransition] = useTransition();
  const [cartaoFiltro, setCartaoFiltro] = useState(TODOS_CARTOES);
  // Pelo id: depois de mover uma parcela, a lista mostra a compra atualizada.
  const [parcelasDe, setParcelasDe] = useState<number | null>(null);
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
      ...resumoNoMes(
        c.primeiraParcela,
        c.quantidade,
        c.ajustes,
        mesAtual,
        c.marcadas,
      ),
    }))
    .sort(
      (x, y) =>
        x.fim.localeCompare(y.fim) ||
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

  // Uma compra pode ter mais de uma parcela no mês (parcela adiantada).
  const qtdMes = ativas.reduce((s, x) => s + x.noMes.length, 0);
  const totalMes = ativas.reduce(
    (s, x) => s + x.noMes.length * x.c.valorParcela,
    0,
  );
  const restante = ativas.reduce(
    (s, x) => s + x.restantes * x.c.valorParcela,
    0,
  );
  const fim = ativas.at(-1)?.fim;

  function excluir(c: CompraParcelada) {
    if (!confirm(`Excluir a compra "${c.descricao}"?`)) return;
    startTransition(async () => {
      const r = await excluirCompraParcelada(c.id);
      if (!r.ok) return void toast.error(r.erro);
      toast.success("Compra excluída");
    });
  }

  function pagarDoMes(c: CompraParcelada, noMes: number[]) {
    startTransition(async () => {
      for (const parcela of noMes) {
        const r = await marcarParcelaPaga({
          compraId: c.id,
          parcela,
          paga: true,
        });
        if (!r.ok) return void toast.error(r.erro);
      }
      toast.success(
        noMes.length === 1
          ? `Parcela ${rotuloParcelas(noMes, 0, c.quantidade)} de ${c.descricao} marcada como paga`
          : `Parcelas ${rotuloParcelas(noMes, 0, c.quantidade)} de ${c.descricao} marcadas como pagas`,
      );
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
              `${qtdMes} ${qtdMes === 1 ? "parcela" : "parcelas"} a pagar na fatura deste mês`,
            ],
            [
              "Restante a pagar",
              formatarBRL(restante),
              "Inclui as parcelas deste mês ainda não pagas",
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

      <Tabs value={visao} onValueChange={(v) => setVisao(v as Visao)}>
        <TabsList>
          <TabsTrigger value="lista">Compras</TabsTrigger>
          <TabsTrigger value="grafico">Por mês</TabsTrigger>
        </TabsList>
      </Tabs>

      {visao === "lista" ? (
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
                  <TableHead className="hidden sm:table-cell">
                    Parcela
                  </TableHead>
                  <TableHead className="hidden xl:table-cell">
                    Período
                  </TableHead>
                  <TableHead className="text-right">Valor</TableHead>
                  <TableHead className="hidden text-right sm:table-cell">
                    Restante
                  </TableHead>
                  <TableHead className="w-10">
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
                {lista.map(
                  ({ c, inicio, fim, situacao, pagas, noMes, restantes }) => {
                    const periodo = `${formatarCompetencia(inicio)} – ${formatarCompetencia(fim)}`;
                    const movidas = Object.values(c.ajustes).filter(
                      Boolean,
                    ).length;
                    return (
                      <TableRow
                        key={c.id}
                        className={cn(
                          "cursor-pointer",
                          situacao.tipo === "finalizada" &&
                            "text-muted-foreground",
                        )}
                        onClick={() => setEditando(c)}
                      >
                        <TableCell className="w-full max-w-0">
                          <div
                            className="truncate font-medium"
                            title={c.descricao}
                          >
                            {c.descricao}
                          </div>
                          <div className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
                            <CreditCard
                              className="size-3.5 shrink-0"
                              aria-hidden
                            />
                            <span className="truncate" title={c.cartao.nome}>
                              {c.cartao.nome}
                            </span>
                            {movidas > 0 && (
                              <span className="truncate">
                                · {movidas}{" "}
                                {movidas === 1
                                  ? "parcela em outro mês"
                                  : "parcelas em outro mês"}
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-muted-foreground tabular-nums xl:hidden">
                            {periodo}
                          </div>
                          {/* No celular a coluna da parcela some: a situação vem aqui. */}
                          <div className="text-xs text-muted-foreground tabular-nums sm:hidden">
                            {rotuloSituacao(situacao, pagas, c.quantidade)}
                          </div>
                        </TableCell>
                        <TableCell className="hidden whitespace-nowrap tabular-nums sm:table-cell">
                          {situacao.tipo === "em_andamento" ? (
                            <div className="grid w-20 gap-1 lg:w-32">
                              <span className="whitespace-normal">
                                {rotuloParcelas(noMes, pagas, c.quantidade)}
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
                                    width: `${((pagas + noMes.length) / c.quantidade) * 100}%`,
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
                        <TableCell className="hidden whitespace-nowrap tabular-nums xl:table-cell">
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
                              {restantes}{" "}
                              {restantes === 1 ? "parcela" : "parcelas"}
                            </div>
                          )}
                        </TableCell>
                        <TableCell
                          className="text-right"
                          onClick={(ev) => ev.stopPropagation()}
                        >
                          <DropdownMenu>
                            <DropdownMenuTrigger
                              render={
                                <Button
                                  size="icon-sm"
                                  variant="ghost"
                                  title="Ações"
                                  aria-label={`Ações de ${c.descricao}`}
                                  disabled={pendente}
                                />
                              }
                            >
                              <EllipsisVertical />
                            </DropdownMenuTrigger>
                            <DropdownMenuContent
                              align="end"
                              className="w-auto min-w-52"
                            >
                              <DropdownMenuItem onClick={() => setEditando(c)}>
                                <Pencil />
                                Editar
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              {noMes.length > 0 && (
                                <DropdownMenuItem
                                  onClick={() => pagarDoMes(c, noMes)}
                                >
                                  <CircleCheck />
                                  {noMes.length === 1
                                    ? "Marcar parcela do mês como paga"
                                    : "Marcar parcelas do mês como pagas"}
                                </DropdownMenuItem>
                              )}
                              <DropdownMenuItem
                                onClick={() => setParcelasDe(c.id)}
                              >
                                <ListOrdered />
                                Parcelas…
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                variant="destructive"
                                onClick={() => excluir(c)}
                              >
                                <Trash2 />
                                Excluir
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </TableCell>
                      </TableRow>
                    );
                  },
                )}
              </TableBody>
              {lista.length > 0 && filtro !== "finalizadas" && (
                <TableFooter>
                  <TableRow>
                    <TableCell>A pagar este mês</TableCell>
                    <TableCell className="hidden sm:table-cell" />
                    <TableCell className="hidden xl:table-cell" />
                    <TableCell className="text-right tabular-nums">
                      {formatarBRL(
                        lista.reduce(
                          (s, x) => s + x.noMes.length * x.c.valorParcela,
                          0,
                        ),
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
      ) : (
        <ParcelasPorMes compras={todas} mesAtual={mesAtual} />
      )}
      {sheet}
      <ParcelasDialog
        compra={compras.find((c) => c.id === parcelasDe) ?? null}
        hoje={hoje}
        onClose={() => setParcelasDe(null)}
      />
    </div>
  );
}
