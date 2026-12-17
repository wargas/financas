"use client";

import { useMemo, useState } from "react";
import type { ColDef, ICellRendererParams } from "ag-grid-community";
import { DataGrid } from "@/components/data-grid";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { TipoCategoria } from "@/lib/db/schema";
import { formatarBRL, formatarBRLCompacto } from "@/lib/format";
import { MESES } from "@/lib/planejamento/tipos";
import {
  avaliar,
  mesesAvaliados,
  situacaoDoMes,
  type CategoriaRelatorio,
  type DadosRelatorio,
  type Status,
} from "@/lib/relatorio/tipos";
import { cn } from "@/lib/utils";
import { useIsMobile } from "@/hooks/use-mobile";
import { MetaChart } from "./meta-chart";
import { LegendaStatus, STATUS, StatusIcone } from "./status";

type Linha = CategoriaRelatorio & { total?: boolean };

const soma = (ns: number[]) => ns.reduce((a, b) => a + b, 0);
const somarMeses = (cs: CategoriaRelatorio[], campo: "metas" | "realizado") =>
  MESES.map((_, i) => soma(cs.map((c) => c[campo][i])));
const pct = (realizado: number, meta: number) => (meta > 0 ? Math.round((realizado / meta) * 100) : null);

// Meses sem "R$" e só com o percentual (meta e valores na dica), para os 12 caberem.
const numero = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function Celula({
  tipo,
  meta,
  realizado,
  status,
  periodo,
  compacta = false,
}: {
  tipo: TipoCategoria;
  meta: number;
  realizado: number;
  status: Status | null;
  periodo: string;
  /** Célula de mês: valor sem "R$" e só o percentual da meta. */
  compacta?: boolean;
}) {
  if (meta === 0 && realizado === 0) return <span className="text-muted-foreground">—</span>;
  const p = pct(realizado, meta);
  const diferenca = realizado - meta;
  const dica = [
    periodo,
    `Meta: ${formatarBRL(meta)}`,
    `${tipo === "despesa" ? "Gasto" : "Recebido"}: ${formatarBRL(realizado)}`,
    meta > 0 ? `Diferença: ${diferenca > 0 ? "+" : ""}${formatarBRL(diferenca)}` : null,
    status ? STATUS[status].rotulo : null,
  ]
    .filter(Boolean)
    .join("\n");
  return (
    <div className="flex h-full flex-col items-end justify-center leading-tight" title={dica}>
      <span className="tabular-nums">
        {compacta ? numero.format(realizado) : formatarBRL(realizado)}
      </span>
      <span className="flex items-center gap-1 text-xs text-muted-foreground tabular-nums">
        {status && <StatusIcone status={status} />}
        {p === null
          ? "sem meta"
          : compacta
            ? `${p}%`
            : `${p}% de ${formatarBRLCompacto(meta)}`}
      </span>
    </div>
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
    <div className="inline-flex rounded-lg bg-muted p-0.5" role="radiogroup" aria-label={rotulo}>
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

export function RelatorioView({ dados }: { dados: DadosRelatorio }) {
  const { mesAtual } = dados;
  const [tipo, setTipo] = useState<TipoCategoria>("despesa");
  const [categoriaId, setCategoriaId] = useState("todas");

  const doTipo = useMemo(() => dados.categorias.filter((c) => c.tipo === tipo), [dados, tipo]);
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
    nAvaliados === 0 ? "Nenhum mês avaliado ainda" : nAvaliados === 1 ? MESES[0] : `${MESES[0]}–${MESES[nAvaliados - 1]}`;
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
      .map((m, i) => avaliar(tipo, m, foco.realizado[i], situacaoDoMes(i + 1, mesAtual)));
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
    () => ({ todas: "Todas as categorias", ...Object.fromEntries(doTipo.map((c) => [String(c.id), c.nome])) }),
    [doTipo],
  );

  function trocarTipo(novo: TipoCategoria) {
    setTipo(novo);
    setCategoriaId("todas");
  }

  // No celular nada fica preso nas laterais: as colunas fixas já passariam da tela.
  const celular = useIsMobile();
  const colunas: ColDef<Linha>[] = [
    {
      field: "nome",
      headerName: "Categoria",
      pinned: celular ? null : "left",
      width: 180,
      cellClass: (p) => (p.data?.total ? "font-semibold" : ""),
    },
    ...MESES.map<ColDef<Linha>>((nome, i) => ({
      colId: `m${i + 1}`,
      headerName: nome,
      // Os meses dividem o espaço que sobrar; abaixo do mínimo, a grade rola.
      flex: 1,
      minWidth: 92,
      type: "rightAligned",
      cellClass: "!px-2",
      headerClass: cn(
        "ag-right-aligned-header !px-2",
        situacaoDoMes(i + 1, mesAtual) === "aberto" && "font-bold",
      ),
      headerTooltip: { fechado: "Mês fechado", aberto: "Mês em andamento", futuro: "Mês futuro" }[
        situacaoDoMes(i + 1, mesAtual)
      ],
      valueGetter: (p) => p.data?.realizado[i],
      cellRenderer: (p: ICellRendererParams<Linha>) =>
        p.data && (
          <Celula
            tipo={p.data.tipo}
            meta={p.data.metas[i]}
            realizado={p.data.realizado[i]}
            status={avaliar(p.data.tipo, p.data.metas[i], p.data.realizado[i], situacaoDoMes(i + 1, mesAtual))}
            periodo={`${p.data.nome} · ${nome}/${dados.ano}`}
            compacta
          />
        ),
    })),
    {
      colId: "acumulado",
      headerName: `Acumulado`,
      headerTooltip: periodoAcumulado,
      width: 182,
      pinned: celular ? null : "right",
      type: "rightAligned",
      valueGetter: (p) => (p.data ? acumulado(p.data).realizado : 0),
      cellRenderer: (p: ICellRendererParams<Linha>) => {
        if (!p.data) return null;
        const a = acumulado(p.data);
        return (
          <Celula
            tipo={p.data.tipo}
            meta={a.meta}
            realizado={a.realizado}
            status={statusAcumulado(p.data)}
            periodo={`${p.data.nome} · acumulado ${periodoAcumulado}`}
          />
        );
      },
    },
    {
      colId: "metaAno",
      headerName: "Meta do ano",
      width: 148,
      pinned: celular ? null : "right",
      type: "rightAligned",
      valueGetter: (p) => (p.data ? soma(p.data.metas) : 0),
      valueFormatter: (p) => formatarBRL(p.value ?? 0),
      cellClass: "tabular-nums text-muted-foreground",
    },
  ];

  const rotuloReal = tipo === "despesa" ? "Gasto" : "Recebido";

  return (
    <div className="flex flex-col gap-4">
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
        <Select items={itensCategoria} value={categoriaId} onValueChange={(v) => setCategoriaId(String(v ?? "todas"))}>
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
        <span className="text-xs text-muted-foreground">Clique numa linha da tabela para focar a categoria.</span>
      </div>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          ["Meta acumulada", formatarBRL(indicadores.meta), periodoAcumulado],
          [`${rotuloReal} acumulado`, formatarBRL(indicadores.realizado), periodoAcumulado],
          [
            "Cumprimento",
            indicadores.cumprimento === null ? "—" : `${indicadores.cumprimento}%`,
            tipo === "despesa" ? "do orçamento usado (até 100% é dentro)" : "da meta recebida (100% ou mais é dentro)",
          ],
          selecionada
            ? [
                "Meses dentro da meta",
                `${indicadores.mesesDentro} de ${indicadores.mesesComMeta}`,
                tipo === "receita" ? "meses fechados" : "inclui o mês em andamento",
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
              <CardTitle className="text-2xl tabular-nums">{valor}</CardTitle>
            </CardHeader>
            <CardContent className="text-xs text-muted-foreground">{detalhe}</CardContent>
          </Card>
        ))}
      </section>

      <Card>
        <CardHeader>
          <CardTitle>
            {foco.nome} · meta × {rotuloReal.toLowerCase()} por competência
          </CardTitle>
          <CardDescription>
            {rotuloReal} = lançamentos com competência no mês (pagos ou não). Meta = planejamento de {dados.ano}.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <MetaChart tipo={tipo} metas={foco.metas} realizado={foco.realizado} />
        </CardContent>
      </Card>

      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <LegendaStatus />
          <span className="text-xs text-muted-foreground">
            Meses em R$, com o % da meta; passe o mouse para ver os valores.
          </span>
        </div>
        <DataGrid<Linha>
          className="h-[calc(100svh-12rem)] min-h-96"
          rowData={doTipo}
          pinnedBottomRowData={[total]}
          columnDefs={colunas}
          defaultColDef={{ sortable: false, suppressMovable: true }}
          rowHeight={52}
          getRowId={(p) => String(p.data.id)}
          getRowStyle={(p) => (p.data?.total ? { fontWeight: 600 } : undefined)}
          rowClass="cursor-pointer"
          getRowClass={(p) => (p.data && String(p.data.id) === categoriaId ? "ag-row-selected" : undefined)}
          onRowClicked={(e) => {
            if (!e.data || e.data.total) return setCategoriaId("todas");
            setCategoriaId((atual) => (atual === String(e.data!.id) ? "todas" : String(e.data!.id)));
          }}
          overlayNoRowsTemplate="Nenhuma categoria deste tipo."
        />
      </div>
    </div>
  );
}
