"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { ArrowDownToLine, Download, Link2 } from "lucide-react";
import { toast } from "sonner";
import type { AgGridReact } from "ag-grid-react";
import type {
  ColDef,
  FirstDataRenderedEvent,
  GridApi,
  ICellRendererParams,
  SuppressMouseEventHandlingParams,
} from "ag-grid-community";
import { DataGrid } from "@/components/data-grid";
import { ConciliarItemDialog } from "@/components/importacao/conciliar-item-dialog";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import type { OpcaoCategoria } from "@/lib/categorias/tipos";
import { competenciaDe, formatarCompetencia, formatarData } from "@/lib/datas";
import { formatarBRL } from "@/lib/format";
import { cn } from "@/lib/utils";
import { importarDoDespezzas } from "@/lib/importacao/actions";
import type { ConsultaImportacao, ItemImportacao } from "@/lib/importacao/tipos";

/**
 * `deslocamento`: competência em meses a partir do mês da data gravada (0 = mesmo mês).
 * `conciliado`: vinculado agora a um lançamento manual (nesta tela).
 */
type Linha = ItemImportacao & { categoriaId: number | null; aVista: boolean; deslocamento: number; conciliado?: boolean };

/** Data e valor que serão gravados: à vista usa a data e o total da compra. */
const efetivo = (l: Linha) =>
  l.aVista && l.compra ? { data: l.compra.data, valor: l.compra.valor } : { data: l.data, valor: l.valor };

const NATUREZA: Record<ItemImportacao["natureza"], string | null> = {
  normal: null,
  transferencia: "Transferência",
  fatura: "Pagamento de fatura",
  saldo_anterior: "Saldo anterior",
};

type Soma = { receitas: number; despesas: number };

/**
 * Soma pelo que será gravado: compra "à vista" vale o total da compra e conta
 * uma vez só, mesmo com várias parcelas dela na lista (a importação também junta).
 */
function somar(linhas: Linha[]): Soma {
  const vistos = new Set<string>();
  const soma = { receitas: 0, despesas: 0 };
  for (const l of linhas) {
    const chave = l.aVista && l.compra ? l.compra.chave : l.chave;
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    soma[l.tipo === "receita" ? "receitas" : "despesas"] += efetivo(l).valor;
  }
  return soma;
}

function QuadroSoma({ titulo, soma, destaque }: { titulo: string; soma: Soma; destaque?: boolean }) {
  const saldo = soma.receitas - soma.despesas;
  return (
    <div className={cn("rounded-xl border p-3", destaque && "bg-muted/50")}>
      <p className="text-xs font-medium text-muted-foreground">{titulo}</p>
      <dl className="mt-1 grid grid-cols-3 gap-2 text-sm">
        {(
          [
            ["Receitas", `+ ${formatarBRL(soma.receitas)}`],
            ["Despesas", `− ${formatarBRL(soma.despesas)}`],
            ["Saldo", `${saldo < 0 ? "− " : ""}${formatarBRL(Math.abs(saldo))}`],
          ] as const
        ).map(([rotulo, valor]) => (
          <div key={rotulo}>
            <dt className="text-xs text-muted-foreground">{rotulo}</dt>
            <dd className="font-semibold tabular-nums">{valor}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export function ImportarView({
  consulta,
  itens,
  categorias,
}: {
  consulta: ConsultaImportacao;
  itens: ItemImportacao[];
  categorias: OpcaoCategoria[];
}) {
  const grid = useRef<AgGridReact<Linha>>(null);
  const [linhas, setLinhas] = useState<Linha[]>(() =>
    // Parcelas vêm marcadas "à vista" (controle por competência); dá para desmarcar por linha.
    itens.map((i) => ({ ...i, categoriaId: i.categoriaSugerida, aVista: !!i.compra && !i.parcelaJaImportada, deslocamento: 0 })),
  );
  const [chavesSelecionadas, setChavesSelecionadas] = useState<Set<string>>(new Set());
  const selecionados = chavesSelecionadas.size;
  const [pendente, startTransition] = useTransition();
  const [conciliando, setConciliando] = useState<Linha | null>(null);
  const temConciliaveis = linhas.some((l) => !l.jaImportado && l.conciliaveis.length > 0);

  /** Depois de conciliar: a linha conta como importada e o lançamento sai das outras sugestões. */
  function conciliado(item: ItemImportacao, lancamentoId: number) {
    setLinhas((prev) =>
      prev.map((l) =>
        l.chave === item.chave
          ? { ...l, jaImportado: true, conciliado: true, conciliaveis: [] }
          : { ...l, conciliaveis: l.conciliaveis.filter((c) => c.id !== lancamentoId) },
      ),
    );
    grid.current?.api.getRowNode(item.chave)?.setSelected(false);
    setConciliando(null);
  }

  const nomeCategoria = useMemo(() => new Map(categorias.map((c) => [c.id, c.nome])), [categorias]);
  const idsPorTipo = useMemo(
    () => ({
      receita: categorias.filter((c) => c.tipo === "receita").map((c) => c.id),
      despesa: categorias.filter((c) => c.tipo === "despesa").map((c) => c.id),
    }),
    [categorias],
  );

  const temParcelas = linhas.some((l) => l.compra && !l.jaImportado);
  const mostrarData = consulta.de !== consulta.ate || temParcelas;

  function alternarAVista(chave: string, aVista: boolean) {
    setLinhas((prev) => prev.map((l) => (l.chave === chave ? { ...l, aVista } : l)));
  }

  /**
   * Copia a categoria (ou a competência) desta linha para as linhas abaixo, na ordem
   * exibida. Já importadas ficam como estão; categoria só vai para linhas do mesmo tipo.
   */
  function repetirAbaixo(api: GridApi<Linha>, origem: Linha, campo: "categoriaId" | "deslocamento") {
    const alvo = new Set<string>();
    let outroTipo = 0;
    let abaixo = false;
    api.forEachNodeAfterFilterAndSort((n) => {
      const l = n.data;
      if (!l) return;
      if (l.chave === origem.chave) return void (abaixo = true);
      if (!abaixo || l.jaImportado) return;
      if (campo === "categoriaId" && l.tipo !== origem.tipo) return void outroTipo++;
      alvo.add(l.chave);
    });
    if (!alvo.size) return void toast.info("Nenhuma linha abaixo para receber este valor.");
    setLinhas((prev) => prev.map((l) => (alvo.has(l.chave) ? { ...l, [campo]: origem[campo] } : l)));
    toast.success(
      `Aplicado a ${alvo.size} linha(s) abaixo.` +
        (outroTipo ? ` ${outroTipo} ${origem.tipo === "despesa" ? "receita(s)" : "despesa(s)"} ficaram como estavam.` : ""),
    );
  }

  const comRepetir = (campo: "categoriaId" | "deslocamento", titulo: string): Partial<ColDef<Linha>> => ({
    cellRenderer: (p: ICellRendererParams<Linha>) => (
      <div className="group/rep flex h-full items-center justify-between gap-1">
        <span className="truncate">{p.valueFormatted ?? p.value}</span>
        {p.data && !p.data.jaImportado && p.data[campo] != null && (
          <button
            type="button"
            data-repetir
            title={titulo}
            aria-label={titulo}
            className="shrink-0 rounded p-0.5 text-muted-foreground opacity-0 transition-opacity hover:bg-muted hover:text-foreground focus-visible:opacity-100 group-hover/rep:opacity-100"
            onClick={() => repetirAbaixo(p.api, p.data!, campo)}
          >
            <ArrowDownToLine className="size-3.5" />
          </button>
        )}
      </div>
    ),
    // Clique no botão não abre o editor da célula.
    cellRendererParams: {
      suppressMouseEventHandling: (p: SuppressMouseEventHandlingParams) =>
        (p.event.target as HTMLElement).closest("[data-repetir]") != null,
    },
  });

  const colunas: ColDef<Linha>[] = [
    {
      colId: "data",
      headerName: "Data",
      width: 110,
      hide: !mostrarData,
      valueGetter: (p) => (p.data ? efetivo(p.data).data : null),
      valueFormatter: (p) => (p.value ? formatarData(p.value) : ""),
    },
    {
      field: "titulo",
      headerName: "Lançamento no Despezzas",
      flex: 1,
      minWidth: 220,
      cellRenderer: (p: ICellRendererParams<Linha>) =>
        p.data && (
          <div className="flex h-full items-center gap-2">
            <span className="truncate">{p.data.titulo}</span>
            {p.data.parcela && <Badge variant="outline" className="font-normal">{p.data.parcela}</Badge>}
            {p.data.jaImportado && (
              <Badge variant="secondary">
                {p.data.conciliado ? "Conciliado" : p.data.importadoAVista ? "Compra já importada à vista" : "Já importado"}
              </Badge>
            )}
            {NATUREZA[p.data.natureza] && <Badge variant="outline">{NATUREZA[p.data.natureza]}</Badge>}
          </div>
        ),
    },
    {
      colId: "conciliar",
      headerName: "Já lançado?",
      headerTooltip: "Lançamentos manuais com o mesmo valor e data próxima: concilie em vez de importar",
      width: 130,
      hide: !temConciliaveis,
      sortable: false,
      cellRendererParams: {
        suppressMouseEventHandling: (p: SuppressMouseEventHandlingParams) =>
          (p.event.target as HTMLElement).closest("button") != null,
      },
      cellRenderer: (p: ICellRendererParams<Linha>) =>
        p.data && !p.data.jaImportado && p.data.conciliaveis.length > 0 ? (
          <div className="flex h-full items-center">
            <Button
              size="xs"
              variant="outline"
              title={
                p.data.conciliaveis.length === 1
                  ? `Parece ser "${p.data.conciliaveis[0].descricao}", lançado à mão`
                  : `${p.data.conciliaveis.length} lançamentos manuais parecidos`
              }
              aria-label={`Conciliar ${p.data.titulo}`}
              onClick={() => setConciliando(p.data!)}
            >
              <Link2 /> Conciliar
              {p.data.conciliaveis.length > 1 && ` (${p.data.conciliaveis.length})`}
            </Button>
          </div>
        ) : null,
    },
    { field: "origem", headerName: "Conta / cartão", width: 160 },
    { field: "despezzasCategoria", headerName: "Categoria no Despezzas", width: 180 },
    {
      colId: "valor",
      headerName: "Valor",
      width: 150,
      type: "rightAligned",
      cellClass: "tabular-nums",
      valueGetter: (p) => (p.data ? efetivo(p.data).valor : null),
      valueFormatter: (p) =>
        p.data ? `${p.data.tipo === "receita" ? "+" : "−"} ${formatarBRL(p.value ?? 0)}` : "",
    },
    {
      colId: "aVista",
      headerName: "À vista",
      headerTooltip: "Importar a compra parcelada inteira, na data da compra (competência)",
      width: 90,
      hide: !temParcelas,
      cellRendererParams: {
        suppressMouseEventHandling: (p: SuppressMouseEventHandlingParams) =>
          (p.event.target as HTMLElement).closest("[role=checkbox]") != null,
      },
      cellRenderer: (p: ICellRendererParams<Linha>) =>
        p.data?.compra && !p.data.jaImportado ? (
          <div
            className="flex h-full items-center justify-center"
            title={
              p.data.parcelaJaImportada
                ? "Outra parcela desta compra já foi importada sozinha; importe parcela a parcela."
                : `${p.data.compra.parcelas}x de ${formatarBRL(p.data.valor)} = ${formatarBRL(p.data.compra.valor)}, comprado em ${formatarData(p.data.compra.data)}`
            }
          >
            <Checkbox
              checked={p.data.aVista}
              disabled={p.data.parcelaJaImportada}
              aria-label="Importar à vista"
              onCheckedChange={(v) => alternarAVista(p.data!.chave, v === true)}
            />
          </div>
        ) : null,
    },
    {
      field: "pago",
      headerName: "Status",
      width: 100,
      valueFormatter: (p) => (p.value ? (p.data?.tipo === "receita" ? "Recebido" : "Pago") : "Pendente"),
    },
    {
      field: "deslocamento",
      headerName: "Competência",
      headerTooltip: "Mês em que conta no planejamento (ex.: salário pago no fim do mês anterior)",
      width: 130,
      editable: (p) => !p.data?.jaImportado,
      singleClickEdit: true,
      cellEditor: "agSelectCellEditor",
      cellEditorParams: { values: [-2, -1, 0, 1, 2] },
      valueFormatter: (p) =>
        p.data ? formatarCompetencia(competenciaDe(efetivo(p.data).data, p.value ?? 0)) : "",
      cellClass: (p) => (p.value ? "font-medium" : "text-muted-foreground"),
      ...comRepetir("deslocamento", "Repetir esta competência nas linhas abaixo"),
    },
    {
      field: "categoriaId",
      headerName: "Categoria no app",
      width: 200,
      editable: (p) => !p.data?.jaImportado,
      singleClickEdit: true,
      cellEditor: "agSelectCellEditor",
      cellEditorParams: (p: { data: Linha }) => ({ values: idsPorTipo[p.data.tipo] }),
      valueFormatter: (p) => (p.value ? nomeCategoria.get(p.value) ?? "" : "Escolher…"),
      cellClass: (p) => (p.value ? "" : "text-muted-foreground italic"),
      ...comRepetir("categoriaId", "Repetir esta categoria nas linhas abaixo (mesmo tipo)"),
    },
  ];

  function preSelecionar(e: FirstDataRenderedEvent<Linha>) {
    e.api.forEachNode((n) => {
      // Os que parecem já lançados à mão ficam de fora: conciliar evita o duplicado.
      if (n.data && n.data.natureza === "normal" && !n.data.jaImportado && !n.data.conciliaveis.length)
        n.setSelected(true);
    });
  }

  function importar() {
    const escolhidos = grid.current?.api.getSelectedRows() ?? [];
    const semCategoria = escolhidos.filter((l) => !l.categoriaId);
    if (!escolhidos.length) return void toast.error("Selecione ao menos um lançamento.");
    if (semCategoria.length) {
      return void toast.error(`Escolha a categoria de ${semCategoria.length} lançamento(s) selecionado(s).`);
    }
    startTransition(async () => {
      const r = await importarDoDespezzas({
        consulta,
        itens: escolhidos.map((l) => ({ chave: l.chave, categoriaId: l.categoriaId!, aVista: l.aVista,
          competencia: competenciaDe(efetivo(l).data, l.deslocamento),
        })),
      });
      if (!r.ok) return void toast.error(r.erro);
      toast.success(`${r.dados.importados} lançamento(s) importado(s).`);
    });
  }

  const resumo = useMemo(() => {
    const novos = linhas.filter((l) => !l.jaImportado);
    return {
      conciliaveis: novos.filter((l) => l.conciliaveis.length > 0).length,
      total: linhas.length,
      novos: novos.length,
      importados: linhas.length - novos.length,
      somaTotal: somar(linhas),
      somaSelecionados: somar(linhas.filter((l) => chavesSelecionadas.has(l.chave))),
    };
  }, [linhas, chavesSelecionadas]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm text-muted-foreground">
          {resumo.total} lançamento(s) {consulta.busca ? `com “${consulta.busca}”` : ""} no Despezzas ·{" "}
          {resumo.importados} já importado(s). Transferências
          e pagamentos de fatura vêm desmarcados.
          {resumo.conciliaveis > 0 &&
            (resumo.conciliaveis === 1
              ? " 1 parece já lançado à mão e vem desmarcado: use “Conciliar” para vincular em vez de importar."
              : ` ${resumo.conciliaveis} parecem já lançados à mão e vêm desmarcados: use “Conciliar” para vincular em vez de importar.`)}
          {temParcelas && " Parcelas são importadas como a compra inteira, na data da compra (desmarque “À vista” para importar só a parcela)."}
        </p>
        <Button className="ml-auto" disabled={pendente || selecionados === 0} onClick={importar}>
          <Download /> Importar {selecionados > 0 ? `${selecionados} selecionado(s)` : ""}
        </Button>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <QuadroSoma titulo={`Selecionados (${selecionados})`} soma={resumo.somaSelecionados} destaque />
        <QuadroSoma titulo={`Total da lista (${resumo.total})`} soma={resumo.somaTotal} />
      </div>
      <DataGrid<Linha>
        ref={grid}
        className="h-[calc(100svh-12rem)] min-h-80"
        rowData={linhas}
        columnDefs={colunas}
        getRowId={(p) => p.data.chave}
        rowSelection={{
          mode: "multiRow",
          isRowSelectable: (n) => !n.data?.jaImportado,
          enableClickSelection: false,
        }}
        onFirstDataRendered={preSelecionar}
        onSelectionChanged={(e) => setChavesSelecionadas(new Set(e.api.getSelectedRows().map((l) => l.chave)))}
        onCellValueChanged={(e) =>
          setLinhas((prev) => prev.map((l) => (l.chave === e.data.chave ? { ...e.data } : l)))
        }
        getRowStyle={(p) => (p.data?.jaImportado ? { opacity: 0.55 } : undefined)}
        onRowDataUpdated={(e) =>
          // Conciliado nesta tela: não pode continuar selecionado para importar.
          e.api.forEachNode((n) => n.data?.jaImportado && n.isSelected() && n.setSelected(false))
        }
        overlayNoRowsTemplate={
          consulta.busca || consulta.origem || consulta.tipoOrigem
            ? "Nenhum lançamento com esses filtros no Despezzas."
            : consulta.de === consulta.ate
              ? "Nenhum lançamento neste dia no Despezzas."
              : "Nenhum lançamento neste período no Despezzas."
        }
      />
      <ConciliarItemDialog item={conciliando} onClose={() => setConciliando(null)} onConciliado={conciliado} />
    </div>
  );
}
