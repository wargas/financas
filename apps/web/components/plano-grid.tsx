"use client";

import { useMemo, useState, useTransition } from "react";
import { ChevronsRight, Trash2 } from "lucide-react";
import type {
  CellClassParams,
  CellValueChangedEvent,
  ColDef,
  ICellRendererParams,
  SuppressMouseEventHandlingParams,
  ValueFormatterParams,
} from "ag-grid-community";
import { DataGrid } from "@/components/data-grid";
import { cn } from "@/lib/utils";
import { useIsMobile } from "@/hooks/use-mobile";
import { EditorMoeda } from "@/components/editor-moeda";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { excluirCategoria, renomearCategoria } from "@/lib/categorias/actions";
import { salvarMetas } from "@/lib/planejamento/actions";
import { MESES, type LinhaPlano } from "@financas/core/planejamento/tipos";

type Linha = LinhaPlano & { total?: boolean };

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const formatar = (p: ValueFormatterParams<Linha, number>) =>
  p.value == null ? "" : brl.format(p.value);
// Meses sem "R$" (o cabeçalho avisa), para os 12 caberem na tela.
const numero = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const formatarMes = (p: ValueFormatterParams<Linha, number>) =>
  p.value == null ? "" : numero.format(p.value);
const soma = (ns: number[]) => ns.reduce((a, b) => a + b, 0);

function somarMeses(linhas: LinhaPlano[]) {
  return MESES.map((_, i) => soma(linhas.map((l) => l.meses[i])));
}

export function PlanoGrid({ ano, linhas: inicial }: { ano: number; linhas: LinhaPlano[] }) {
  const [linhas, setLinhas] = useState(inicial);
  // Dados novos do servidor (ex.: depois de "Atualizar dados" ou de uma action)
  // substituem a cópia local, que só guarda as edições otimistas.
  const [recebidas, setRecebidas] = useState(inicial);
  if (inicial !== recebidas) {
    setRecebidas(inicial);
    setLinhas(inicial);
  }
  const [, startTransition] = useTransition();

  // Linhas fixas no rodapé: totais e saldo planejado.
  const totais = useMemo<Linha[]>(() => {
    const receitas = somarMeses(linhas.filter((l) => l.tipo === "receita"));
    const despesas = somarMeses(linhas.filter((l) => l.tipo === "despesa"));
    const saldo = receitas.map((r, i) => r - despesas[i]);
    return [
      { id: -1, nome: "Total de receitas", tipo: "receita", meses: receitas, total: true },
      { id: -2, nome: "Total de despesas", tipo: "despesa", meses: despesas, total: true },
      { id: -3, nome: "Saldo", tipo: "receita", meses: saldo, total: true },
    ];
  }, [linhas]);

  function atualizarLinha(id: number, fn: (l: LinhaPlano) => LinhaPlano) {
    setLinhas((prev) => prev.map((l) => (l.id === id ? fn(l) : l)));
  }

  function executar(acao: () => Promise<{ ok: true } | { ok: false; erro: string }>, desfazer?: () => void) {
    startTransition(async () => {
      const r = await acao();
      if (!r.ok) {
        desfazer?.();
        toast.error(r.erro);
      }
    });
  }

  function onCellValueChanged(e: CellValueChangedEvent<Linha>) {
    const linha = e.data;
    const campo = e.colDef.colId!;
    if (campo === "nome") {
      const anterior = e.oldValue as string;
      atualizarLinha(linha.id, (l) => ({ ...l, nome: e.newValue }));
      executar(
        () => renomearCategoria(linha.id, e.newValue),
        () => atualizarLinha(linha.id, (l) => ({ ...l, nome: anterior })),
      );
      return;
    }
    const mes = Number(campo.slice(1)); // "m1".."m12"
    const novo = Number(e.newValue ?? 0);
    const anterior = Number(e.oldValue ?? 0);
    const setMes = (v: number) => (l: LinhaPlano) => ({
      ...l,
      meses: l.meses.map((x, i) => (i === mes - 1 ? v : x)),
    });
    atualizarLinha(linha.id, setMes(novo));
    executar(
      () => salvarMetas(linha.id, ano, [mes], novo),
      () => atualizarLinha(linha.id, setMes(anterior)),
    );
  }

  /** Copia o valor do mês `origem` (0..11) para todos os meses seguintes do ano. */
  function repetirParaProximos(linha: LinhaPlano, origem: number) {
    const anterior = linha.meses;
    const valor = linha.meses[origem];
    const destinos = MESES.map((_, i) => i).filter((i) => i > origem);
    if (!destinos.length) return;
    atualizarLinha(linha.id, (l) => ({
      ...l,
      meses: l.meses.map((x, i) => (i > origem ? valor : x)),
    }));
    executar(
      () => salvarMetas(linha.id, ano, destinos.map((i) => i + 1), valor),
      () => atualizarLinha(linha.id, (l) => ({ ...l, meses: anterior })),
    );
  }

  function excluir(linha: LinhaPlano) {
    if (!confirm(`Excluir a categoria "${linha.nome}" e todas as suas metas?`)) return;
    executar(() => excluirCategoria(linha.id));
  }

  const editavel = (p: { data?: Linha }) => !p.data?.total;
  const classeValor = (p: CellClassParams<Linha>) => {
    if (p.data?.id === -3) return (p.value ?? 0) < 0 ? "text-red-600 dark:text-red-400" : "text-emerald-600 dark:text-emerald-400";
    return "";
  };

  // No celular nada fica preso nas laterais: as colunas fixas já passariam da tela.
  const celular = useIsMobile();
  const colunas: ColDef<Linha>[] = [
    {
      colId: "nome",
      headerName: "Categoria",
      pinned: celular ? null : "left",
      width: 180,
      editable: editavel,
      valueGetter: (p) => p.data?.nome,
      valueSetter: (p) => {
        const v = String(p.newValue ?? "").trim();
        if (!v) return false;
        p.data.nome = v;
        return true;
      },
    },
    {
      colId: "tipo",
      headerName: "Tipo",
      width: 84,
      hide: celular,
      headerClass: "!px-2",
      valueGetter: (p) => (p.data?.total ? "" : p.data?.tipo === "receita" ? "Receita" : "Despesa"),
      cellClass: (p) =>
        cn("!px-2", p.data?.tipo === "receita" ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400"),
    },
    ...MESES.map<ColDef<Linha>>((nome, i) => ({
      colId: `m${i + 1}`,
      headerName: nome,
      headerTooltip: `${nome}/${ano}, em R$`,
      // Mantém o alinhamento à direita do tipo "rightAligned" com menos espaço.
      headerClass: "ag-right-aligned-header !px-2",
      // Os meses dividem o espaço que sobrar; abaixo do mínimo, a grade rola.
      flex: 1,
      minWidth: 92,
      type: "rightAligned",
      editable: editavel,
      cellEditor: EditorMoeda,
      valueGetter: (p) => p.data?.meses[i],
      valueSetter: (p) => {
        const v = p.newValue == null || p.newValue === "" ? 0 : Number(p.newValue);
        if (!Number.isFinite(v) || v < 0) return false;
        p.data.meses = p.data.meses.map((x, j) => (j === i ? v : x));
        return true;
      },
      valueFormatter: formatarMes,
      cellClass: (p) => ["!px-2", classeValor(p)].join(" "),
      cellRenderer: (p: ICellRendererParams<Linha, number>) => (
        <div className="group/mes relative flex h-full items-center justify-end">
          {p.data && !p.data.total && i < 11 && (
            <button
              type="button"
              data-repetir
              title={`Repetir este valor de ${MESES[i + 1]} a Dez`}
              className="absolute left-0 rounded bg-background p-0.5 text-muted-foreground opacity-0 transition-opacity hover:bg-muted hover:text-foreground group-hover/mes:opacity-100"
              onClick={() => repetirParaProximos(p.data!, i)}
            >
              <ChevronsRight className="size-3.5" />
            </button>
          )}
          <span>{p.valueFormatted}</span>
        </div>
      ),
      // Clique no botão não deve abrir o editor da célula.
      cellRendererParams: {
        suppressMouseEventHandling: (p: SuppressMouseEventHandlingParams) =>
          (p.event.target as HTMLElement).closest("[data-repetir]") != null,
      },
    })),
    {
      colId: "total",
      headerName: "Total do ano",
      width: 168,
      pinned: celular ? null : "right",
      type: "rightAligned",
      valueGetter: (p) => (p.data ? soma(p.data.meses) : 0),
      valueFormatter: formatar,
      cellClass: (p) => ["font-semibold", classeValor(p)].join(" "),
    },
    {
      colId: "acoes",
      headerName: "",
      width: 56,
      pinned: celular ? null : "right",
      sortable: false,
      cellRenderer: (p: ICellRendererParams<Linha>) =>
        p.data && !p.data.total ? (
          <div className="flex h-full items-center">
            <Button
              size="icon-sm"
              variant="ghost"
              title="Excluir categoria"
              onClick={() => excluir(p.data!)}
            >
              <Trash2 />
            </Button>
          </div>
        ) : null,
    },
  ];

  return (
    <div className="flex flex-col gap-2">
      <DataGrid<Linha>
        // Ocupa a altura da tela abaixo do cabeçalho e das instruções.
        className="h-[calc(100svh-15rem)] min-h-80 md:h-[calc(100svh-11rem)]"
        rowData={linhas}
        pinnedBottomRowData={totais}
        columnDefs={colunas}
        defaultColDef={{ sortable: false, suppressMovable: true }}
        getRowId={(p) => String(p.data.id)}
        getRowStyle={(p) => (p.data?.total ? { fontWeight: 600 } : undefined)}
        onCellValueChanged={onCellValueChanged}
        stopEditingWhenCellsLoseFocus
        singleClickEdit
        overlayNoRowsTemplate="Nenhuma categoria. Crie em Categorias ou no botão acima."
      />
    </div>
  );
}
