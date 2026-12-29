"use client";

import { useState } from "react";
import { HandCoins, ListOrdered, Pencil, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatarData } from "@financas/core/datas";
import { formatarTaxa, resumoEmprestimo } from "@financas/core/emprestimos/calculo";
import type { Emprestimo } from "@financas/core/emprestimos/tipos";
import { formatarBRL } from "@financas/core/format";
import { EmprestimoSheet, type EmprestimoEmEdicao } from "./emprestimo-sheet";
import { EmprestimosGrafico } from "./emprestimos-grafico";
import { ParcelasDialog } from "./parcelas-dialog";

export type AbaEmprestimos = "emprestimos" | "grafico";

export function EmprestimosView({
  emprestimos,
  hoje,
  abaInicial,
}: {
  emprestimos: Emprestimo[];
  /** "YYYY-MM-DD" */
  hoje: string;
  abaInicial: AbaEmprestimos;
}) {
  const [editando, setEditando] = useState<EmprestimoEmEdicao>(undefined);
  const [aba, setAba] = useState<AbaEmprestimos>(abaInicial);
  // A aba fica na URL (sem navegar), para recarregar no mesmo lugar; a primeira é o padrão.
  function trocarAba(nova: AbaEmprestimos) {
    setAba(nova);
    const url = new URL(window.location.href);
    if (nova === "emprestimos") url.searchParams.delete("aba");
    else url.searchParams.set("aba", nova);
    window.history.replaceState(null, "", url);
  }
  const [vendoId, setVendoId] = useState<number | null>(null);
  // Derivado das props: depois de editar, o modal mostra os dados novos.
  const vendo = emprestimos.find((e) => e.id === vendoId) ?? null;

  const lista = emprestimos.map((e) => ({
    e,
    r: resumoEmprestimo({ ...e, taxa: e.taxaPercentual / 100 }, hoje),
  }));
  // Quitados vão para o fim.
  lista.sort((a, b) => Number(a.r.quitado) - Number(b.r.quitado));
  const ativos = lista.filter((x) => !x.r.quitado);
  const semData = ativos.filter((x) => x.r.saldo === null).length;
  const totais = {
    contratado: ativos.reduce((s, x) => s + x.e.valor, 0),
    // Só o balão em aberto não conta como parcela do mês.
    parcelas: ativos.reduce(
      (s, x) => s + (x.r.restantes === 0 ? 0 : x.e.parcela),
      0,
    ),
    saldo: ativos.reduce((s, x) => s + (x.r.saldo ?? 0), 0),
    juros: ativos.reduce((s, x) => s + x.r.juros, 0),
  };

  const sheet = (
    <EmprestimoSheet
      emprestimo={editando}
      onClose={() => setEditando(undefined)}
    />
  );

  if (!emprestimos.length) {
    return (
      <>
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed p-10 text-center">
          <HandCoins className="size-8 text-muted-foreground" />
          <div>
            <p className="font-medium">Nenhum empréstimo cadastrado</p>
            <p className="text-sm text-muted-foreground">
              Cadastre cada empréstimo com o valor, a taxa, a parcela e o prazo.
            </p>
          </div>
          <Button onClick={() => setEditando(null)}>
            <Plus /> Novo empréstimo
          </Button>
        </div>
        {sheet}
      </>
    );
  }

  return (
    <Tabs
      value={aba}
      onValueChange={(v) => trocarAba(v as AbaEmprestimos)}
      className="gap-4 [contain:inline-size]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <TabsList>
          <TabsTrigger value="emprestimos">Empréstimos</TabsTrigger>
          <TabsTrigger value="grafico">Gráfico</TabsTrigger>
        </TabsList>
        <Button onClick={() => setEditando(null)}>
          <Plus /> Novo empréstimo
        </Button>
      </div>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Indicador
          titulo="Parcelas por mês"
          valor={totais.parcelas}
          detalhe={`${ativos.length} ${ativos.length === 1 ? "empréstimo em andamento" : "empréstimos em andamento"}`}
        />
        <Indicador
          titulo="Saldo devedor"
          valor={totais.saldo}
          detalhe={
            semData
              ? `Fora da soma: ${semData === 1 ? "1 empréstimo" : `${semData} empréstimos`} sem o vencimento da 1ª parcela`
              : "Valor para quitar hoje, pela taxa de cada um"
          }
        />
        <Indicador
          titulo="Valor contratado"
          valor={totais.contratado}
          detalhe="Dos empréstimos em andamento"
        />
        <Indicador
          titulo="Juros totais"
          valor={totais.juros}
          detalhe={
            ativos.some((x) => x.e.balao > 0)
              ? "Parcelas × prazo + balões − valor contratado"
              : "Parcelas × prazo − valor contratado"
          }
        />
      </section>

      <TabsContent value="emprestimos" className="flex flex-col gap-4">
        <section className="grid gap-4 lg:grid-cols-2">
          {lista.map(({ e, r }) => (
            <Card
              key={e.id}
              size="sm"
              className={r.quitado ? "opacity-70" : undefined}
            >
              <CardHeader>
                <CardTitle className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setVendoId(e.id)}
                    className="truncate text-left hover:underline"
                  >
                    {e.descricao}
                  </button>
                  {r.quitado ? (
                    <Badge variant="secondary">Quitado</Badge>
                  ) : r.pagas !== null ? (
                    <Badge variant="outline">
                      {r.pagas} de {e.prazo} pagas
                    </Badge>
                  ) : null}
                </CardTitle>
                <CardDescription>
                  {formatarBRL(e.parcela)} × {e.prazo}{" "}
                  {e.prazo === 1 ? "mês" : "meses"} a{" "}
                  {formatarTaxa(e.taxaPercentual / 100)} a.m.
                  {e.balao > 0 && ` + balão de ${formatarBRL(r.balaoFinal)}`}
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-3 text-sm">
                <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
                  <Dado rotulo="Contratado" valor={formatarBRL(e.valor)} />
                  <Dado rotulo="Total a pagar" valor={formatarBRL(r.total)} />
                  <Dado rotulo="Juros" valor={formatarBRL(r.juros)} />
                  {r.saldo !== null && (
                    <Dado rotulo="Saldo devedor" valor={formatarBRL(r.saldo)} />
                  )}
                  {e.balao > 0 && (
                    <Dado
                      rotulo="Balão no vencimento"
                      valor={formatarBRL(r.balaoFinal)}
                    />
                  )}
                  {r.faltam !== null && (
                    <Dado rotulo="Faltam" valor={formatarBRL(r.faltam)} />
                  )}
                  {r.ultima && (
                    <Dado
                      rotulo={
                        r.proxima
                          ? r.proximaBalao
                            ? r.proxima < hoje
                              ? "Balão atrasado"
                              : "Balão"
                            : r.proxima < hoje
                              ? "Parcela atrasada"
                              : "Próxima parcela"
                          : "Última parcela"
                      }
                      valor={formatarData(r.proxima ?? r.ultima)}
                    />
                  )}
                </dl>
                {r.pagas !== null ? (
                  <div className="grid gap-1.5">
                    <div
                      className="h-2 overflow-hidden rounded-full bg-muted"
                      role="progressbar"
                      aria-label="Parcelas pagas"
                      aria-valuenow={r.pagas}
                      aria-valuemin={0}
                      aria-valuemax={e.prazo}
                    >
                      <div
                        className="h-full bg-primary"
                        style={{ width: `${(r.pagas / e.prazo) * 100}%` }}
                      />
                    </div>
                    {r.proxima && r.ultima && (
                      <p className="text-xs text-muted-foreground">
                        Última parcela em {formatarData(r.ultima)}
                      </p>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Informe o vencimento da 1ª parcela para ver as parcelas
                    pagas e o saldo devedor.
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setVendoId(e.id)}
                  >
                    <ListOrdered /> Ver parcelas
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setEditando(e)}
                  >
                    <Pencil /> Editar
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </section>
        <p className="text-xs text-muted-foreground">
          Sem marcação, as parcelas com vencimento até hoje (
          {formatarData(hoje)}) contam como pagas; em “Ver parcelas” dá para
          marcar à mão. O saldo devedor traz as parcelas em aberto a valor
          presente pela taxa do contrato.
        </p>
      </TabsContent>
      <TabsContent value="grafico">
        <EmprestimosGrafico emprestimos={emprestimos} hoje={hoje} />
      </TabsContent>
      {sheet}
      <ParcelasDialog
        emprestimo={vendo}
        hoje={hoje}
        onClose={() => setVendoId(null)}
      />
    </Tabs>
  );
}

function Indicador({
  titulo,
  valor,
  detalhe,
}: {
  titulo: string;
  valor: number;
  detalhe: string;
}) {
  return (
    <Card size="sm">
      <CardHeader>
        <CardDescription>{titulo}</CardDescription>
        <CardTitle className="text-2xl tabular-nums">
          {formatarBRL(valor)}
        </CardTitle>
      </CardHeader>
      <CardContent className="text-xs text-muted-foreground">
        {detalhe}
      </CardContent>
    </Card>
  );
}

function Dado({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{rotulo}</dt>
      <dd className="tabular-nums">{valor}</dd>
    </div>
  );
}
