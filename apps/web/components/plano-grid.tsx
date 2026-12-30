"use client";

import { useMemo, useState, useSyncExternalStore, useTransition } from "react";
import { ChevronDown, ChevronRight, ChevronsRight, CircleHelp, Loader2, Trash2 } from "lucide-react";
import type {
  CellClassParams,
  CellValueChangedEvent,
  ColDef,
  ICellRendererParams,
  ITooltipParams,
  RowClassParams,
  SuppressMouseEventHandlingParams,
  ValueFormatterParams,
} from "ag-grid-community";
import { DataGrid } from "@/components/data-grid";
import { cn } from "@/lib/utils";
import { useIsMobile } from "@/hooks/use-mobile";
import { EditorMoeda } from "@/components/editor-moeda";
import { NovaCategoriaButton } from "@/components/categorias/nova-categoria-button";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { toast } from "sonner";
import { excluirCategoria, renomearCategoria } from "@/lib/categorias/actions";
import { copiarAno, previaCopiaAno, salvarMetas } from "@/lib/planejamento/actions";
import { MESES, type LinhaPlano } from "@financas/core/planejamento/tipos";
import type { TipoCategoria } from "@financas/core/db/schema";

/**
 * Linha da grade: uma categoria, o cabeçalho de um grupo (receitas ou despesas,
 * com o subtotal) ou o saldo no rodapé.
 */
type Linha = LinhaPlano & { grupo?: TipoCategoria; total?: boolean };

const ID_SALDO = -3;
const ID_GRUPO: Record<TipoCategoria, number> = { receita: -10, despesa: -11 };
const NOME_GRUPO: Record<TipoCategoria, string> = { receita: "Receitas", despesa: "Despesas" };

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
// Meses sem "R$" (o cabeçalho avisa), para os 12 caberem na tela.
const numero = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const porcento = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 0 });
const soma = (ns: number[]) => ns.reduce((a, b) => a + b, 0);
const zerada = (l: LinhaPlano) => l.meses.every((v) => !v);
const COR_POSITIVO = "text-emerald-600 dark:text-emerald-400";
const COR_NEGATIVO = "text-red-600 dark:text-red-400";

function somarMeses(linhas: LinhaPlano[]) {
  return MESES.map((_, i) => soma(linhas.map((l) => l.meses[i])));
}

/** Zero vira "—" (menos ruído), menos no saldo, onde zero é informação. */
function formatarValor(p: ValueFormatterParams<Linha, number>, comMoeda = false) {
  if (p.value == null) return "";
  if (!p.value && p.data?.id !== ID_SALDO) return "—";
  return comMoeda ? brl.format(p.value) : numero.format(p.value);
}

// "Ocultar categorias zeradas" fica guardado no navegador.
const CHAVE_OCULTAR = "planejamento:ocultar-zeradas";
function assinarOcultar(avisar: () => void) {
  window.addEventListener("storage", avisar);
  window.addEventListener(CHAVE_OCULTAR, avisar);
  return () => {
    window.removeEventListener("storage", avisar);
    window.removeEventListener(CHAVE_OCULTAR, avisar);
  };
}
function useOcultarZeradas() {
  const valor = useSyncExternalStore(
    assinarOcultar,
    () => localStorage.getItem(CHAVE_OCULTAR) === "1",
    () => false,
  );
  const definir = (v: boolean) => {
    localStorage.setItem(CHAVE_OCULTAR, v ? "1" : "0");
    window.dispatchEvent(new Event(CHAVE_OCULTAR));
  };
  return [valor, definir] as const;
}

export function PlanoGrid({
  ano,
  mesAtual,
  linhas: inicial,
}: {
  ano: number;
  /** Mês de hoje (1–12) quando o ano mostrado é o atual; senão null. */
  mesAtual: number | null;
  linhas: LinhaPlano[];
}) {
  const [linhas, setLinhas] = useState(inicial);
  // Dados novos do servidor (ex.: depois de "Atualizar dados" ou de uma action)
  // substituem a cópia local, que só guarda as edições otimistas.
  const [recebidas, setRecebidas] = useState(inicial);
  if (inicial !== recebidas) {
    setRecebidas(inicial);
    setLinhas(inicial);
  }
  const [, startTransition] = useTransition();
  const [fechados, setFechados] = useState<ReadonlySet<TipoCategoria>>(new Set());
  const [ocultarZeradas, setOcultarZeradas] = useOcultarZeradas();

  const resumo = useMemo(() => {
    const receitas = somarMeses(linhas.filter((l) => l.tipo === "receita"));
    const despesas = somarMeses(linhas.filter((l) => l.tipo === "despesa"));
    const saldo = receitas.map((r, i) => r - despesas[i]);
    return {
      receitas,
      despesas,
      saldo,
      receitaAno: soma(receitas),
      despesaAno: soma(despesas),
      saldoAno: soma(saldo),
      mesesNegativos: saldo.filter((s) => s < 0).length,
      zeradas: linhas.filter(zerada).length,
      categorias: {
        receita: linhas.filter((l) => l.tipo === "receita").length,
        despesa: linhas.filter((l) => l.tipo === "despesa").length,
      },
    };
  }, [linhas]);

  // Cada grupo: o cabeçalho com o subtotal e, se aberto, as categorias.
  const linhasDaGrade = useMemo<Linha[]>(
    () =>
      (["receita", "despesa"] as const).flatMap((tipo) => {
        const cabecalho: Linha = {
          id: ID_GRUPO[tipo],
          nome: NOME_GRUPO[tipo],
          tipo,
          meses: tipo === "receita" ? resumo.receitas : resumo.despesas,
          grupo: tipo,
        };
        if (fechados.has(tipo)) return [cabecalho];
        const doTipo = linhas.filter(
          (l) => l.tipo === tipo && (!ocultarZeradas || !zerada(l)),
        );
        return [cabecalho, ...doTipo];
      }),
    [linhas, resumo, fechados, ocultarZeradas],
  );

  const rodape = useMemo<Linha[]>(
    () => [{ id: ID_SALDO, nome: "Saldo", tipo: "receita", meses: resumo.saldo, total: true }],
    [resumo],
  );

  function alternarGrupo(tipo: TipoCategoria) {
    setFechados((prev) => {
      const novo = new Set(prev);
      if (novo.has(tipo)) novo.delete(tipo);
      else novo.add(tipo);
      return novo;
    });
  }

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

  const ehCategoria = (d?: Linha): d is Linha => !!d && !d.grupo && !d.total;
  const editavel = (p: { data?: Linha }) => ehCategoria(p.data);
  const mudou = (d: Linha | undefined, i: number) =>
    ehCategoria(d) && i > 0 && d.meses[i] !== d.meses[i - 1];
  const corSaldo = (v: number | null | undefined) =>
    (v ?? 0) < 0 ? cn("!bg-red-500/10", COR_NEGATIVO) : COR_POSITIVO;

  // No celular nada fica preso nas laterais: as colunas fixas já passariam da tela.
  const celular = useIsMobile();
  const colunas: ColDef<Linha>[] = [
    {
      colId: "nome",
      headerName: "Categoria",
      pinned: celular ? null : "left",
      width: 230,
      editable: editavel,
      tooltipValueGetter: (p: ITooltipParams<Linha>) =>
        ehCategoria(p.data) ? `${p.data.nome} · clique para renomear` : undefined,
      valueGetter: (p) => p.data?.nome,
      valueSetter: (p) => {
        const v = String(p.newValue ?? "").trim();
        if (!v) return false;
        p.data.nome = v;
        return true;
      },
      cellRenderer: (p: ICellRendererParams<Linha>) => {
        const g = p.data?.grupo;
        if (!g) return <span className="truncate">{p.value}</span>;
        const aberto = !fechados.has(g);
        const Icone = aberto ? ChevronDown : ChevronRight;
        return (
          <button
            type="button"
            data-grupo
            aria-expanded={aberto}
            className="flex h-full w-full items-center gap-1.5 text-left"
            onClick={() => alternarGrupo(g)}
          >
            <Icone className="size-4 shrink-0 text-muted-foreground" />
            <span>{p.value}</span>
            <span className="text-xs font-normal text-muted-foreground">
              {resumo.categorias[g]}
            </span>
          </button>
        );
      },
      cellRendererParams: {
        suppressMouseEventHandling: (p: SuppressMouseEventHandlingParams) =>
          (p.event.target as HTMLElement).closest("[data-grupo]") != null,
      },
    },
    ...MESES.map<ColDef<Linha>>((nome, i) => {
      const atual = mesAtual === i + 1;
      const passado = mesAtual !== null && i + 1 < mesAtual;
      return {
        colId: `m${i + 1}`,
        headerName: nome,
        headerTooltip: atual ? `${nome}/${ano} (mês atual), em R$` : `${nome}/${ano}, em R$`,
        // Mantém o alinhamento à direita do tipo "rightAligned" com menos espaço.
        headerClass: cn("ag-right-aligned-header !px-2", atual && "bg-primary/10 text-primary"),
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
        valueFormatter: (p) => formatarValor(p),
        tooltipValueGetter: (p: ITooltipParams<Linha>) =>
          mudou(p.data, i)
            ? `Muda em ${nome}: era ${brl.format(p.data!.meses[i - 1])} em ${MESES[i - 1]}`
            : undefined,
        cellClass: (p: CellClassParams<Linha, number>) => {
          const saldo = p.data?.id === ID_SALDO;
          return cn(
            "!px-2",
            atual && "bg-primary/5",
            passado && "opacity-60",
            !p.value && !saldo && "text-muted-foreground/60",
            mudou(p.data, i) && "!bg-amber-500/15 font-medium",
            saldo && corSaldo(p.value),
          );
        },
        cellRenderer: (p: ICellRendererParams<Linha, number>) => (
          <div className="group/mes relative flex h-full items-center justify-end">
            {ehCategoria(p.data) && i < 11 && (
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
      };
    }),
    {
      colId: "total",
      headerName: "Total do ano",
      width: 190,
      pinned: celular ? null : "right",
      type: "rightAligned",
      valueGetter: (p) => (p.data ? soma(p.data.meses) : 0),
      valueFormatter: (p) => formatarValor(p, true),
      cellClass: (p: CellClassParams<Linha, number>) => {
        const saldo = p.data?.id === ID_SALDO;
        return cn(
          "font-semibold",
          !p.value && !saldo && "font-normal text-muted-foreground/60",
          saldo && corSaldo(p.value),
        );
      },
      cellRenderer: (p: ICellRendererParams<Linha, number>) => {
        // Nas despesas, quanto a categoria pesa no total de despesas do ano.
        const parte =
          ehCategoria(p.data) && p.data.tipo === "despesa" && p.value && resumo.despesaAno
            ? p.value / resumo.despesaAno
            : null;
        return (
          <div className="flex h-full items-center justify-end gap-2">
            {parte !== null && (
              <span
                className="text-xs font-normal text-muted-foreground"
                title={`${porcento.format(parte)} das despesas planejadas no ano`}
              >
                {porcento.format(parte)}
              </span>
            )}
            <span>{p.valueFormatted}</span>
          </div>
        );
      },
    },
    {
      colId: "acoes",
      headerName: "",
      width: 56,
      pinned: celular ? null : "right",
      sortable: false,
      cellRenderer: (p: ICellRendererParams<Linha>) =>
        ehCategoria(p.data) ? (
          <div className="flex h-full items-center">
            <Button
              size="icon-sm"
              variant="ghost"
              title="Excluir categoria"
              aria-label={`Excluir a categoria ${p.data.nome}`}
              // Só aparece com o mouse na linha (ou no foco); em telas de toque, sempre.
              className="text-muted-foreground opacity-0 transition-opacity hover:text-destructive focus-visible:opacity-100 [.ag-row-hover_&]:opacity-100 [@media(hover:none)]:opacity-100"
              onClick={() => excluir(p.data!)}
            >
              <Trash2 />
            </Button>
          </div>
        ) : null,
    },
  ];

  const classeDaLinha = (p: RowClassParams<Linha>) =>
    cn(
      p.data?.grupo && "!bg-muted/70 font-semibold",
      p.data?.total && "font-semibold",
      ehCategoria(p.data) && zerada(p.data) && "text-muted-foreground",
    );

  const sobra = resumo.receitaAno ? resumo.saldoAno / resumo.receitaAno : null;
  const cartoes: [string, string, string, string?][] = [
    ["Receitas no ano", brl.format(resumo.receitaAno), `${resumo.categorias.receita} categorias`],
    ["Despesas no ano", brl.format(resumo.despesaAno), `${resumo.categorias.despesa} categorias`],
    [
      "Saldo no ano",
      brl.format(resumo.saldoAno),
      resumo.mesesNegativos
        ? `${resumo.mesesNegativos} ${resumo.mesesNegativos === 1 ? "mês" : "meses"} no negativo`
        : "nenhum mês no negativo",
      resumo.saldoAno < 0 ? COR_NEGATIVO : COR_POSITIVO,
    ],
    [
      "Sobra da receita",
      sobra === null ? "—" : porcento.format(sobra),
      "saldo sobre as receitas do ano",
      sobra !== null && sobra < 0 ? COR_NEGATIVO : undefined,
    ],
  ];

  return (
    <div className="flex flex-col gap-3">
      <dl className="grid grid-cols-2 gap-2 md:gap-3 lg:grid-cols-4">
        {cartoes.map(([rotulo, valor, dica, cor]) => (
          <div key={rotulo} className="rounded-xl border p-3">
            <dt className="text-xs text-muted-foreground">{rotulo}</dt>
            <dd className={cn("text-base font-semibold tabular-nums md:text-lg", cor)}>{valor}</dd>
            <dd className="text-xs text-muted-foreground">{dica}</dd>
          </div>
        ))}
      </dl>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label className="flex items-center gap-2 font-normal text-muted-foreground">
          <Switch checked={ocultarZeradas} onCheckedChange={setOcultarZeradas} />
          Ocultar categorias zeradas{resumo.zeradas > 0 && ` (${resumo.zeradas})`}
        </Label>
        <div className="flex items-center gap-1">
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="text-muted-foreground"
                  aria-label="Como editar"
                />
              }
            >
              <CircleHelp />
            </TooltipTrigger>
            <TooltipContent className="max-w-xs">
              Valores em R$. Clique numa célula para editar a meta e no nome para renomear. Passe o
              mouse sobre um mês e use » para repetir o valor nos meses seguintes. Em amarelo, os
              meses em que a meta muda.
            </TooltipContent>
          </Tooltip>
          <CopiarAno ano={ano} />
          <NovaCategoriaButton />
        </div>
      </div>

      <DataGrid<Linha>
        // Ocupa a altura da tela abaixo do cabeçalho, do resumo e da barra.
        className="h-[calc(100svh-22rem)] min-h-80 md:h-[calc(100svh-16rem)]"
        rowData={linhasDaGrade}
        pinnedBottomRowData={rodape}
        columnDefs={colunas}
        defaultColDef={{ sortable: false, suppressMovable: true }}
        getRowId={(p) => String(p.data.id)}
        getRowClass={classeDaLinha}
        onCellValueChanged={onCellValueChanged}
        stopEditingWhenCellsLoseFocus
        singleClickEdit
        tooltipShowDelay={400}
        overlayNoRowsTemplate="Nenhuma categoria. Crie em Categorias ou no botão acima."
      />
    </div>
  );
}

/** Copia as metas do ano anterior, depois de mostrar quantas serão criadas. */
function CopiarAno({ ano }: { ano: number }) {
  const [pendente, iniciar] = useTransition();
  const origem = ano - 1;

  function copiar() {
    iniciar(async () => {
      const previa = await previaCopiaAno(origem, ano);
      if (!previa.ok) return void toast.error(previa.erro);
      const { novas, mantidas } = previa.dados;
      if (!novas) {
        toast.info(
          mantidas
            ? `Todas as metas de ${origem} já existem em ${ano}.`
            : `Não há metas em ${origem} para copiar.`,
        );
        return;
      }
      const texto =
        `Copiar ${novas} ${novas === 1 ? "meta" : "metas"} de ${origem} para ${ano}?` +
        (mantidas
          ? ` ${mantidas} ${mantidas === 1 ? "meta que já existe" : "metas que já existem"} em ${ano} ${mantidas === 1 ? "fica" : "ficam"} como ${mantidas === 1 ? "está" : "estão"}.`
          : "");
      if (!confirm(texto)) return;
      const r = await copiarAno(origem, ano);
      if (!r.ok) return void toast.error(r.erro);
      toast.success(`${novas} ${novas === 1 ? "meta copiada" : "metas copiadas"} de ${origem}`);
    });
  }

  return (
    <Button variant="ghost" size="sm" disabled={pendente} onClick={copiar}>
      {pendente && <Loader2 className="animate-spin" />}
      Copiar metas de {origem}
    </Button>
  );
}
