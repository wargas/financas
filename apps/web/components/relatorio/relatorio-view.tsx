"use client";

import { useMemo, useState } from "react";
import type {
  ColDef,
  ColGroupDef,
  ICellRendererParams,
} from "ag-grid-community";
import { DataGrid } from "@/components/data-grid";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { TipoCategoria } from "@financas/core/db/schema";
import { formatarBRL } from "@financas/core/format";
import { MESES } from "@financas/core/planejamento/tipos";
import {
  avaliar,
  mesesAvaliados,
  situacaoDoMes,
  type CategoriaRelatorio,
  type DadosRelatorio,
  type LancamentoCartao,
  type Status,
} from "@financas/core/relatorio/tipos";
import { cn } from "@/lib/utils";
import { useIsMobile } from "@/hooks/use-mobile";
import { CartaoRelatorio } from "./cartao-relatorio";
import { CategoriasChart } from "./categorias-chart";
import { MetaChart } from "./meta-chart";
import { LegendaStatus, STATUS, StatusIcone } from "./status";

type Linha = CategoriaRelatorio & { total?: boolean };

/** Abas do relatório; a escolhida fica na URL (?aba=grafico, ?aba=cartao…). */
export type AbaRelatorio = "tabela" | "grafico" | "categorias" | "cartao";

const soma = (ns: number[]) => ns.reduce((a, b) => a + b, 0);
const somarMeses = (cs: CategoriaRelatorio[], campo: "metas" | "realizado") =>
  MESES.map((_, i) => soma(cs.map((c) => c[campo][i])));
const pct = (realizado: number, meta: number) =>
  meta > 0 ? Math.round((realizado / meta) * 100) : null;

// Valores sem "R$" (o aviso acima da grade diz que são reais), para caber mais.
const numero = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Meta e realizado de uma categoria num período (um mês ou o acumulado). */
type Periodo = { meta: number; realizado: number; status: Status | null };

/** Dica do período: valores completos, diferença e situação. */
function dicaPeriodo(
  tipo: TipoCategoria,
  rotulo: string,
  { meta, realizado, status }: Periodo,
) {
  const diferenca = realizado - meta;
  return [
    rotulo,
    `Meta: ${formatarBRL(meta)}`,
    `${tipo === "despesa" ? "Gasto" : "Recebido"}: ${formatarBRL(realizado)}`,
    meta > 0
      ? `Diferença: ${diferenca > 0 ? "+" : ""}${formatarBRL(diferenca)}`
      : null,
    status ? STATUS[status].rotulo : null,
  ]
    .filter(Boolean)
    .join("\n");
}

/** Célula de % da meta: ícone da situação e o percentual, na cor dela. */
function CelulaPercentual({
  periodo: { meta, realizado, status },
  dica,
}: {
  periodo: Periodo;
  dica: string;
}) {
  if (meta === 0 && realizado === 0)
    return <span className="text-muted-foreground">—</span>;
  const p = pct(realizado, meta);
  return (
    <span
      className="flex h-full items-center justify-end gap-1 tabular-nums"
      title={dica}
    >
      {status && <StatusIcone status={status} />}
      <span
        className={cn(
          status ? STATUS[status].cor : "text-muted-foreground",
          status === "dentro" && "text-foreground",
        )}
      >
        {p === null ? "—" : `${p}%`}
      </span>
    </span>
  );
}

function Segmentos<T extends string>({
  valor,
  opcoes,
  onChange,
  rotulo,
}: {
  valor: T;
  opcoes: [T, string][];
  onChange: (v: T) => void;
  rotulo: string;
}) {
  return (
    <div
      className="inline-flex rounded-lg bg-muted p-0.5"
      role="radiogroup"
      aria-label={rotulo}
    >
      {opcoes.map(([v, nome]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={valor === v}
          onClick={() => onChange(v)}
          className={cn(
            "rounded-md px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors",
            valor === v && "bg-background text-foreground shadow-sm",
          )}
        >
          {nome}
        </button>
      ))}
    </div>
  );
}

export function RelatorioView({
  dados,
  cartao,
  abaInicial = "tabela",
}: {
  dados: DadosRelatorio;
  /** Despesas no cartão de crédito do ano (aba "Cartão"). */
  cartao: LancamentoCartao[];
  abaInicial?: AbaRelatorio;
}) {
  const [aba, setAba] = useState<AbaRelatorio>(abaInicial);
  // Guarda a aba na URL (sem navegar), para recarregar a página no mesmo lugar.
  function trocarAba(nova: AbaRelatorio) {
    setAba(nova);
    const url = new URL(window.location.href);
    if (nova === "tabela") url.searchParams.delete("aba");
    else url.searchParams.set("aba", nova);
    window.history.replaceState(null, "", url);
  }
  const { mesAtual } = dados;
  const [tipo, setTipo] = useState<TipoCategoria>("despesa");
  const [categoriaId, setCategoriaId] = useState("todas");

  const doTipo = useMemo(
    () => dados.categorias.filter((c) => c.tipo === tipo),
    [dados, tipo],
  );
  const selecionada = doTipo.find((c) => String(c.id) === categoriaId);

  // Linha de total do tipo (rodapé da grade e "todas as categorias" no gráfico).
  const total = useMemo<Linha>(
    () => ({
      id: -1,
      nome: tipo === "despesa" ? "Total de despesas" : "Total de receitas",
      tipo,
      metas: somarMeses(doTipo, "metas"),
      realizado: somarMeses(doTipo, "realizado"),
      total: true,
    }),
    [doTipo, tipo],
  );
  const foco = selecionada ?? total;

  // Acumulado: despesas até o mês corrente; receitas só meses fechados.
  const nAvaliados = mesesAvaliados(tipo, mesAtual);
  const periodoAcumulado =
    nAvaliados === 0
      ? "Nenhum mês avaliado ainda"
      : nAvaliados === 1
        ? MESES[0]
        : `${MESES[0]}–${MESES[nAvaliados - 1]}`;
  const acumulado = (c: CategoriaRelatorio) => ({
    meta: soma(c.metas.slice(0, nAvaliados)),
    realizado: soma(c.realizado.slice(0, nAvaliados)),
  });
  const statusAcumulado = (c: CategoriaRelatorio) => {
    if (nAvaliados === 0) return null;
    const a = acumulado(c);
    return avaliar(c.tipo, a.meta, a.realizado, "fechado");
  };

  const indicadores = (() => {
    const a = acumulado(foco);
    const statusMeses = foco.metas
      .slice(0, nAvaliados)
      .map((m, i) =>
        avaliar(tipo, m, foco.realizado[i], situacaoDoMes(i + 1, mesAtual)),
      );
    return {
      ...a,
      cumprimento: pct(a.realizado, a.meta),
      mesesDentro: statusMeses.filter((s) => s === "dentro").length,
      mesesComMeta: statusMeses.filter((s) => s !== null).length,
      categoriasFora: doTipo.filter((c) => {
        const s = statusAcumulado(c);
        return s === "fora" || s === "atencao" || s === "sem_meta";
      }).length,
    };
  })();

  const itensCategoria = useMemo(
    () => ({
      todas: "Todas as categorias",
      ...Object.fromEntries(doTipo.map((c) => [String(c.id), c.nome])),
    }),
    [doTipo],
  );

  function trocarTipo(novo: TipoCategoria) {
    setTipo(novo);
    setCategoriaId("todas");
  }

  const rotuloValor = tipo === "despesa" ? "Despesa" : "Receita";

  /** Grupo de colunas de um período: Meta | Despesa (ou Receita) | %. */
  function grupoPeriodo({
    id,
    titulo,
    dicaCabecalho,
    destaque = false,
    largo = false,
    rotulo,
    periodo,
  }: {
    id: string;
    titulo: string;
    dicaCabecalho?: string;
    destaque?: boolean;
    /** Acumulado: valores maiores. */
    largo?: boolean;
    rotulo: (c: CategoriaRelatorio) => string;
    periodo: (c: CategoriaRelatorio) => Periodo;
  }): ColGroupDef<Linha> {
    const largura = largo ? 118 : 96;
    // Borda à esquerda separa um período do outro.
    const inicio = "!border-l !border-l-border";
    const valor = (
      campo: "meta" | "realizado",
      extra?: string,
    ): ColDef<Linha> => ({
      colId: `${id}-${campo}`,
      headerName: campo === "meta" ? "Meta" : rotuloValor,
      width: largura,
      type: "rightAligned",
      headerClass: cn(
        "ag-right-aligned-header !px-2",
        campo === "meta" && inicio,
      ),
      cellClass: cn(
        "ag-right-aligned-cell !px-2 tabular-nums",
        campo === "meta" ? cn(inicio, "text-muted-foreground") : extra,
      ),
      valueGetter: (p) => (p.data ? periodo(p.data)[campo] : null),
      valueFormatter: (p) => (p.value ? numero.format(p.value) : "—"),
      tooltipValueGetter: (p) =>
        p.data
          ? dicaPeriodo(p.data.tipo, rotulo(p.data), periodo(p.data))
          : undefined,
    });
    return {
      groupId: id,
      headerName: titulo,
      headerTooltip: dicaCabecalho,
      headerClass: cn(
        "[&_.ag-header-group-cell-label]:justify-center",
        inicio,
        destaque && "font-bold",
      ),
      marryChildren: true,
      children: [
        valor("meta"),
        valor("realizado"),
        {
          colId: `${id}-pct`,
          headerName: "%",
          width: 72,
          type: "rightAligned",
          headerClass: "ag-right-aligned-header !px-2",
          cellClass: "!px-2",
          valueGetter: (p) => {
            if (!p.data) return null;
            const { meta, realizado } = periodo(p.data);
            return pct(realizado, meta);
          },
          cellRenderer: (p: ICellRendererParams<Linha>) =>
            p.data && (
              <CelulaPercentual
                periodo={periodo(p.data)}
                dica={dicaPeriodo(p.data.tipo, rotulo(p.data), periodo(p.data))}
              />
            ),
        },
      ],
    };
  }

  // No celular nada fica preso nas laterais: as colunas fixas já passariam da tela.
  const celular = useIsMobile();
  const colunas: (ColDef<Linha> | ColGroupDef<Linha>)[] = [
    {
      field: "nome",
      headerName: "Categoria",
      pinned: celular ? null : "left",
      width: 180,
      cellClass: (p) => (p.data?.total ? "font-semibold" : ""),
    },
    ...MESES.map((nome, i) =>
      grupoPeriodo({
        id: `m${i + 1}`,
        titulo: nome,
        dicaCabecalho: {
          fechado: "Mês fechado",
          aberto: "Mês em andamento",
          futuro: "Mês futuro",
        }[situacaoDoMes(i + 1, mesAtual)],
        destaque: situacaoDoMes(i + 1, mesAtual) === "aberto",
        rotulo: (c) => `${c.nome} · ${nome}/${dados.ano}`,
        periodo: (c) => ({
          meta: c.metas[i],
          realizado: c.realizado[i],
          status: avaliar(
            c.tipo,
            c.metas[i],
            c.realizado[i],
            situacaoDoMes(i + 1, mesAtual),
          ),
        }),
      }),
    ),
    grupoPeriodo({
      id: "acumulado",
      titulo: "Acumulado",
      dicaCabecalho: periodoAcumulado,
      largo: true,
      rotulo: (c) => `${c.nome} · acumulado ${periodoAcumulado}`,
      periodo: (c) => ({ ...acumulado(c), status: statusAcumulado(c) }),
    }),
    {
      colId: "metaAno",
      headerName: "Meta do ano",
      width: 128,
      type: "rightAligned",
      headerClass: "ag-right-aligned-header !border-l !border-l-border",
      valueGetter: (p) => (p.data ? soma(p.data.metas) : 0),
      valueFormatter: (p) => numero.format(p.value ?? 0),
      cellClass:
        "tabular-nums text-muted-foreground !border-l !border-l-border",
    },
  ];

  const rotuloReal = tipo === "despesa" ? "Gasto" : "Recebido";

  const despesasPorMes = useMemo(
    () =>
      somarMeses(
        dados.categorias.filter((c) => c.tipo === "despesa"),
        "realizado",
      ),
    [dados],
  );

  return (
    // As abas ficam no topo: filtros e indicadores abaixo delas são das metas e
    // não aparecem na aba do cartão.
    <Tabs
      value={aba}
      onValueChange={(v) => trocarAba(v as AbaRelatorio)}
      className="gap-4"
    >
      <TabsList>
        <TabsTrigger value="tabela">Tabela</TabsTrigger>
        <TabsTrigger value="grafico">Gráfico</TabsTrigger>
        <TabsTrigger value="categorias">Por categoria</TabsTrigger>
        <TabsTrigger value="cartao">Cartão</TabsTrigger>
      </TabsList>
      {aba !== "cartao" && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Segmentos
              rotulo="Tipo"
              valor={tipo}
              onChange={trocarTipo}
              opcoes={[
                ["despesa", "Despesas"],
                ["receita", "Receitas"],
              ]}
            />
            <Select
              items={itensCategoria}
              value={categoriaId}
              onValueChange={(v) => setCategoriaId(String(v ?? "todas"))}
            >
              <SelectTrigger size="sm" className="w-56" aria-label="Categoria">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(itensCategoria).map(([id, nome]) => (
                  <SelectItem key={id} value={id}>
                    {nome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <span className="text-xs text-muted-foreground">
              Clique numa linha da tabela para focar a categoria.
            </span>
          </div>

          <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[
              [
                "Meta acumulada",
                formatarBRL(indicadores.meta),
                periodoAcumulado,
              ],
              [
                `${rotuloReal} acumulado`,
                formatarBRL(indicadores.realizado),
                periodoAcumulado,
              ],
              [
                "Cumprimento",
                indicadores.cumprimento === null
                  ? "—"
                  : `${indicadores.cumprimento}%`,
                tipo === "despesa"
                  ? "do orçamento usado (até 100% é dentro)"
                  : "da meta recebida (100% ou mais é dentro)",
              ],
              selecionada
                ? [
                    "Meses dentro da meta",
                    `${indicadores.mesesDentro} de ${indicadores.mesesComMeta}`,
                    tipo === "receita"
                      ? "meses fechados"
                      : "inclui o mês em andamento",
                  ]
                : [
                    "Categorias fora da meta",
                    `${indicadores.categoriasFora} de ${doTipo.length}`,
                    `no acumulado ${periodoAcumulado}`,
                  ],
            ].map(([titulo, valor, detalhe]) => (
              <Card key={titulo} size="sm">
                <CardHeader>
                  <CardDescription>{titulo}</CardDescription>
                  <CardTitle className="text-2xl tabular-nums">
                    {valor}
                  </CardTitle>
                </CardHeader>
                <CardContent className="text-xs text-muted-foreground">
                  {detalhe}
                </CardContent>
              </Card>
            ))}
          </section>
        </>
      )}

      <TabsContent value="tabela">
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
            <LegendaStatus />
            <span className="text-xs text-muted-foreground">
              Valores em R$. Passe o mouse para ver a diferença e a situação.
            </span>
          </div>
          <DataGrid<Linha>
            className="h-[calc(100svh-12rem)] min-h-96"
            rowData={doTipo}
            pinnedBottomRowData={[total]}
            columnDefs={colunas}
            defaultColDef={{ sortable: false, suppressMovable: true }}
            getRowId={(p) => String(p.data.id)}
            getRowStyle={(p) =>
              p.data?.total ? { fontWeight: 600 } : undefined
            }
            rowClass="cursor-pointer"
            getRowClass={(p) =>
              p.data && String(p.data.id) === categoriaId
                ? "ag-row-selected"
                : undefined
            }
            onRowClicked={(e) => {
              if (!e.data || e.data.total) return setCategoriaId("todas");
              setCategoriaId((atual) =>
                atual === String(e.data!.id) ? "todas" : String(e.data!.id),
              );
            }}
            overlayNoRowsTemplate="Nenhuma categoria deste tipo."
          />
        </div>
      </TabsContent>
      <TabsContent value="grafico">
        <Card>
          <CardHeader>
            <CardTitle>
              {foco.nome} · meta × {rotuloReal.toLowerCase()} por competência
            </CardTitle>
            <CardDescription>
              {rotuloReal} = lançamentos com competência no mês (pagos ou não).
              Meta = planejamento de {dados.ano}.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <MetaChart
              tipo={tipo}
              metas={foco.metas}
              realizado={foco.realizado}
            />
          </CardContent>
        </Card>
      </TabsContent>
      <TabsContent value="categorias">
        <CategoriasChart
          // Foco e período recomeçam ao trocar de tipo ou de ano.
          key={`${tipo}-${dados.ano}`}
          categorias={doTipo}
          tipo={tipo}
          ano={dados.ano}
        />
      </TabsContent>
      <TabsContent value="cartao">
        <CartaoRelatorio
          lancamentos={cartao}
          ano={dados.ano}
          mesAtual={mesAtual}
          despesasPorMes={despesasPorMes}
        />
      </TabsContent>
    </Tabs>
  );
}
