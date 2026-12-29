"use client";

import { useState, useTransition } from "react";
import {
  CalendarPlus,
  CreditCard,
  Pencil,
  Plus,
  Repeat,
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
import { excluirAssinatura } from "@/lib/assinaturas/actions";
import { diasEntre, proximoVencimento } from "@financas/core/assinaturas/calculo";
import type {
  Assinatura,
  MesLancado,
  OpcaoCartao,
  UltimaCobranca,
} from "@financas/core/assinaturas/tipos";
import type { OpcaoCategoria } from "@financas/core/categorias/tipos";
import { formatarData } from "@financas/core/datas";
import { formatarBRL } from "@financas/core/format";
import { MESES } from "@financas/core/planejamento/tipos";
import { AssinaturaSheet, type AssinaturaEmEdicao } from "./assinatura-sheet";
import { LancarSheet } from "./lancar-sheet";

/** Vencimentos nos próximos dias ganham destaque. */
const DIAS_AVISO = 7;

const quando = (dias: number) =>
  dias === 0 ? "vence hoje" : dias === 1 ? "vence amanhã" : `em ${dias} dias`;

export function AssinaturasView({
  assinaturas,
  categorias,
  lancados,
  cobrancas,
  cartoes,
  hoje,
}: {
  assinaturas: Assinatura[];
  /** Categorias de despesa, para lançar. */
  categorias: OpcaoCategoria[];
  lancados: MesLancado[];
  /** Última cobrança reconhecida no Despezzas, por id da assinatura. */
  cobrancas: Record<number, UltimaCobranca>;
  /** Cartões de crédito do Despezzas (vazio sem credenciais). */
  cartoes: OpcaoCartao[];
  /** "YYYY-MM-DD" */
  hoje: string;
}) {
  const [editando, setEditando] = useState<AssinaturaEmEdicao>(undefined);
  const [pendente, startTransition] = useTransition();
  const [lancando, setLancando] = useState(false);

  // Ordem pelo próximo vencimento: a que vence primeiro fica no topo.
  const lista = assinaturas
    .map((a) => {
      const proximo = proximoVencimento(a.diaVencimento, hoje);
      return { a, proximo, dias: diasEntre(hoje, proximo) };
    })
    .sort(
      (x, y) => x.dias - y.dias || x.a.descricao.localeCompare(y.a.descricao),
    );
  const mensal = assinaturas.reduce((s, a) => s + a.valor, 0);
  // Último mês (competência "YYYY-MM") já lançado de cada assinatura.
  const ultimoLancado = new Map<number, string>();
  const qtdLancada = new Map<number, number>();
  for (const l of lancados) {
    const atual = ultimoLancado.get(l.assinaturaId);
    if (!atual || l.competencia > atual)
      ultimoLancado.set(l.assinaturaId, l.competencia);
    qtdLancada.set(l.assinaturaId, (qtdLancada.get(l.assinaturaId) ?? 0) + 1);
  }
  const rotuloMes = (chave: string) =>
    `${MESES[Number(chave.slice(5, 7)) - 1]}/${chave.slice(0, 4)}`;
  const seguinte = lista[0];
  const emBreve = lista.filter((x) => x.dias <= DIAS_AVISO);

  function excluir(a: Assinatura) {
    if (!confirm(`Excluir a assinatura "${a.descricao}"?`)) return;
    startTransition(async () => {
      const r = await excluirAssinatura(a.id);
      if (!r.ok) return void toast.error(r.erro);
      toast.success("Assinatura excluída");
    });
  }

  const sheet = (
    <AssinaturaSheet
      assinatura={editando}
      cartoes={cartoes}
      hoje={hoje}
      onClose={() => setEditando(undefined)}
    />
  );

  if (!assinaturas.length) {
    return (
      <>
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed p-10 text-center">
          <Repeat className="size-8 text-muted-foreground" />
          <div>
            <p className="font-medium">Nenhuma assinatura cadastrada</p>
            <p className="text-sm text-muted-foreground">
              Cadastre cada serviço com o valor mensal e o dia do vencimento.
            </p>
          </div>
          <Button onClick={() => setEditando(null)}>
            <Plus /> Nova assinatura
          </Button>
        </div>
        {sheet}
      </>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="outline" onClick={() => setLancando(true)}>
          <CalendarPlus /> Lançar nos lançamentos
        </Button>
        <Button onClick={() => setEditando(null)}>
          <Plus /> Nova assinatura
        </Button>
      </div>

      <section className="grid gap-4 sm:grid-cols-3">
        {(
          [
            [
              "Total por mês",
              formatarBRL(mensal),
              `${assinaturas.length} ${assinaturas.length === 1 ? "assinatura" : "assinaturas"}`,
            ],
            [
              "Total por ano",
              formatarBRL(mensal * 12),
              "12 meses no valor atual",
            ],
            [
              "Próximo vencimento",
              seguinte ? formatarData(seguinte.proximo) : "—",
              seguinte
                ? `${seguinte.a.descricao} · ${formatarBRL(seguinte.a.valor)}`
                : "",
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
        <CardHeader>
          <CardTitle>Assinaturas</CardTitle>
          <CardDescription>
            Pela ordem do próximo vencimento.
            {emBreve.length > 0 &&
              ` ${emBreve.length} ${emBreve.length === 1 ? "vence" : "vencem"} nos próximos ${DIAS_AVISO} dias.`}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Descrição</TableHead>
                <TableHead className="hidden sm:table-cell">
                  Vencimento
                </TableHead>
                <TableHead className="hidden sm:table-cell">
                  Lançado até
                </TableHead>
                <TableHead className="hidden text-right md:table-cell">
                  Última cobrança
                </TableHead>
                <TableHead className="text-right">Valor mensal</TableHead>
                <TableHead className="w-10 sm:w-20">
                  <span className="sr-only">Ações</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {lista.map(({ a, proximo, dias }) => {
                const vencimento = (
                  <>
                    <span>
                      Dia {a.diaVencimento} ·{" "}
                      {formatarData(proximo).slice(0, 5)}
                    </span>
                    {dias <= DIAS_AVISO && (
                      <Badge variant={dias <= 1 ? "default" : "secondary"}>
                        {quando(dias)}
                      </Badge>
                    )}
                  </>
                );
                const ultimo = ultimoLancado.get(a.id);
                const qtd = qtdLancada.get(a.id) ?? 0;
                const lancadoAte = ultimo ? (
                  <span
                    title={`${qtd} ${qtd === 1 ? "mês lançado" : "meses lançados"}`}
                  >
                    {rotuloMes(ultimo)}
                  </span>
                ) : (
                  <span className="text-muted-foreground">Não lançado</span>
                );
                const cobranca = cobrancas[a.id];
                return (
                  <TableRow
                    key={a.id}
                    className="cursor-pointer"
                    onClick={() => setEditando(a)}
                  >
                    <TableCell className="w-full max-w-0">
                      <div className="truncate font-medium" title={a.descricao}>
                        {a.descricao}
                      </div>
                      {a.cartao && (
                        <div className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
                          <CreditCard
                            className="size-3.5 shrink-0"
                            aria-hidden
                          />
                          <span className="truncate" title={a.cartao.nome}>
                            {a.cartao.nome}
                          </span>
                        </div>
                      )}
                      {/* No celular o vencimento vai para a 2ª linha. */}
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground sm:hidden">
                        {vencimento}
                      </div>
                      <div className="text-xs text-muted-foreground sm:hidden">
                        {ultimo
                          ? `Lançado até ${rotuloMes(ultimo)}`
                          : "Não lançado"}
                      </div>
                      {/* Até o md a última cobrança vai para baixo do nome. */}
                      {cobranca && (
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground md:hidden">
                          <span>
                            Cobrada {formatarBRL(cobranca.valor)} em{" "}
                            {formatarData(cobranca.data).slice(0, 5)}
                          </span>
                          <Diferenca cobranca={cobranca} valor={a.valor} />
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="hidden tabular-nums sm:table-cell">
                      <div className="flex items-center gap-2">
                        {vencimento}
                      </div>
                    </TableCell>
                    <TableCell className="hidden tabular-nums sm:table-cell">
                      {lancadoAte}
                    </TableCell>
                    <TableCell className="hidden text-right tabular-nums md:table-cell">
                      {cobranca ? (
                        <div
                          className="flex flex-col items-end gap-0.5"
                          title={`Cobrada em ${formatarData(cobranca.data)} como "${cobranca.titulo}"`}
                        >
                          <span>{formatarBRL(cobranca.valor)}</span>
                          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                            <Diferenca cobranca={cobranca} valor={a.valor} />
                            {formatarData(cobranca.data).slice(0, 5)}
                          </span>
                        </div>
                      ) : (
                        <span
                          className="text-muted-foreground"
                          title="Nenhuma cobrança reconhecida no Despezzas nos últimos meses. Preencha o nome na fatura da assinatura."
                        >
                          —
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatarBRL(a.valor)}
                    </TableCell>
                    <TableCell onClick={(ev) => ev.stopPropagation()}>
                      <div className="flex justify-end gap-1">
                        {/* No celular, tocar na linha já edita. */}
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          className="hidden sm:inline-flex"
                          aria-label={`Editar ${a.descricao}`}
                          onClick={() => setEditando(a)}
                        >
                          <Pencil />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Excluir ${a.descricao}`}
                          disabled={pendente}
                          onClick={() => excluir(a)}
                        >
                          <Trash2 />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableCell>Total por mês</TableCell>
                <TableCell className="hidden sm:table-cell" />
                <TableCell className="hidden sm:table-cell" />
                <TableCell className="hidden md:table-cell" />
                <TableCell className="text-right tabular-nums">
                  {formatarBRL(mensal)}
                </TableCell>
                <TableCell />
              </TableRow>
            </TableFooter>
          </Table>
        </CardContent>
      </Card>
      {sheet}
      <LancarSheet
        aberto={lancando}
        onClose={() => setLancando(false)}
        assinaturas={lista.map((x) => x.a)}
        categorias={categorias}
        lancados={lancados}
        hoje={hoje}
      />
    </div>
  );
}

/** Diferença da cobrança para o valor cadastrado, quando é de 1% ou mais. */
function Diferenca({
  cobranca,
  valor,
}: {
  cobranca: UltimaCobranca;
  valor: number;
}) {
  if (!cobranca.outroValor) return null;
  const pct = Math.round(((cobranca.valor - valor) / valor) * 100);
  return (
    <Badge
      variant={pct > 0 ? "destructive" : "secondary"}
      title={`Cadastrada ${formatarBRL(valor)}`}
    >
      {pct > 0 ? "+" : "−"}
      {Math.abs(pct)}%
    </Badge>
  );
}
