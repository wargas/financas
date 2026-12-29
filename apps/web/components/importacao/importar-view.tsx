"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowDownToLine, Ban, Download, Eye, EyeOff, Link2, Repeat, Undo2 } from "lucide-react";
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
import type { OpcaoCategoria } from "@financas/core/categorias/tipos";
import { competenciaDe, formatarCompetencia, formatarData } from "@financas/core/datas";
import { formatarBRL } from "@financas/core/format";
import { cn } from "@/lib/utils";
import { importarDoDespezzas, marcarSemEfeito } from "@/lib/importacao/actions";
import type { ConsultaImportacao, ItemImportacao } from "@financas/core/importacao/tipos";

/**
 * `deslocamento`: competência em meses a partir do mês da data gravada (0 = mesmo mês).
 * `conciliado`: vinculado agora a um lançamento manual (nesta tela).
 */
type Linha = ItemImportacao & {
  categoriaId: number | null;
  aVista: boolean;
  deslocamento: number;
  conciliado?: boolean;
  /** Também no fluxo de caixa; null = segue a opção geral do topo. */
  noCaixa: boolean | null;
};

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

/** "Adicionar também ao fluxo de caixa": a escolha fica guardada no navegador. */
const CHAVE_NO_CAIXA = "importar-no-caixa";
const EVENTO_NO_CAIXA = "importar-no-caixa-mudou";

function assinarNoCaixa(avisar: () => void) {
  window.addEventListener("storage", avisar);
  window.addEventListener(EVENTO_NO_CAIXA, avisar);
  return () => {
    window.removeEventListener("storage", avisar);
    window.removeEventListener(EVENTO_NO_CAIXA, avisar);
  };
}

function useNoCaixa() {
  const valor = useSyncExternalStore(
    assinarNoCaixa,
    () => localStorage.getItem(CHAVE_NO_CAIXA) === "1",
    () => false,
  );
  const definir = (v: boolean) => {
    localStorage.setItem(CHAVE_NO_CAIXA, v ? "1" : "0");
    window.dispatchEvent(new Event(EVENTO_NO_CAIXA));
  };
  return [valor, definir] as const;
}

/** Já importada ou marcada sem efeito: não entra na importação nem se edita. */
const inativa = (l: Linha) => l.jaImportado || l.semEfeito;

/** Parcela a partir da 2ª ("3/10"): a compra entra pela 1ª, então essas não aparecem. */
const parcelaSeguinte = (i: ItemImportacao) => Number(i.parcela?.split("/")[0]) > 1;

export function ImportarView({
  consulta,
  itens,
  categorias,
  onImportado,
}: {
  consulta: ConsultaImportacao;
  itens: ItemImportacao[];
  categorias: OpcaoCategoria[];
  /** Depois de importar: busca de novo, para a lista mostrar o que entrou. */
  onImportado?: () => void;
}) {
  const grid = useRef<AgGridReact<Linha>>(null);
  const parcelasOcultas = useMemo(() => itens.filter(parcelaSeguinte).length, [itens]);
  const [linhas, setLinhas] = useState<Linha[]>(() =>
    // Parcelas vêm marcadas "à vista" (controle por competência); dá para desmarcar por linha.
    itens.filter((i) => !parcelaSeguinte(i)).map((i) => ({ ...i, categoriaId: i.categoriaSugerida, aVista: !!i.compra && !i.parcelaJaImportada, deslocamento: 0, noCaixa: null })),
  );
  const [chavesSelecionadas, setChavesSelecionadas] = useState<Set<string>>(new Set());
  const selecionados = chavesSelecionadas.size;
  const [pendente, startTransition] = useTransition();
  // Opção geral (guardada no navegador); cada linha pode marcar ou desmarcar a sua.
  const [noCaixaPadrao, setNoCaixaPadrao] = useNoCaixa();
  const vaiParaCaixa = (l: Linha) => l.noCaixa ?? noCaixaPadrao;
  function alternarNoCaixa(chave: string, valor: boolean) {
    setLinhas((prev) => prev.map((l) => (l.chave === chave ? { ...l, noCaixa: valor } : l)));
  }
  // A coluna "Caixa" depende da opção geral, que não está nos dados da linha:
  // a grade não percebe a mudança sozinha.
  useEffect(() => {
    grid.current?.api?.refreshCells({ columns: ["noCaixa"], force: true });
  }, [noCaixaPadrao, linhas]);
  /** A opção do topo vale para todas as linhas de novo. */
  function definirNoCaixaGeral(valor: boolean) {
    setNoCaixaPadrao(valor);
    // Objetos novos em todas: a grade só redesenha as linhas que mudaram.
    setLinhas((prev) => prev.map((l) => ({ ...l, noCaixa: null })));
  }
  const router = useRouter();
  const [conciliando, setConciliando] = useState<Linha | null>(null);
  // Já importados (e conciliados) ficam escondidos; o botão no topo mostra de novo.
  const [mostrarImportados, setMostrarImportados] = useState(false);
  // Marcados "sem efeito" também: não aparecem até pedir.
  const [mostrarSemEfeito, setMostrarSemEfeito] = useState(false);
  const visiveis = useMemo(
    () =>
      linhas.filter(
        (l) => (mostrarImportados || !l.jaImportado) && (mostrarSemEfeito || !l.semEfeito),
      ),
    [linhas, mostrarImportados, mostrarSemEfeito],
  );
  const qtdSemEfeito = linhas.filter((l) => l.semEfeito).length;

  /** Marca ou desmarca "sem efeito" no Despezzas: guardado para as próximas consultas. */
  function definirSemEfeito(chaves: string[], semEfeito: boolean) {
    startTransition(async () => {
      const r = await marcarSemEfeito(chaves, semEfeito);
      if (!r.ok) return void toast.error(r.erro);
      const alvo = new Set(chaves);
      setLinhas((prev) => prev.map((l) => (alvo.has(l.chave) ? { ...l, semEfeito } : l)));
      const n = chaves.length;
      if (semEfeito)
        toast.success(
          n === 1 ? "1 lançamento marcado sem efeito" : `${n} lançamentos marcados sem efeito`,
          {
            description: "Fica escondido nas próximas consultas.",
            action: { label: "Desfazer", onClick: () => definirSemEfeito(chaves, false) },
          },
        );
      else toast.success(n === 1 ? "1 lançamento voltou para a lista" : `${n} lançamentos voltaram para a lista`);
    });
  }
  const temConciliaveis = linhas.some((l) => !inativa(l) && l.conciliaveis.length > 0);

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

  const temParcelas = linhas.some((l) => l.compra && !inativa(l));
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
      if (!abaixo || inativa(l)) return;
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
        {p.data && !inativa(p.data) && p.data[campo] != null && (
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
      cellRendererParams: {
        suppressMouseEventHandling: (p: SuppressMouseEventHandlingParams) =>
          (p.event.target as HTMLElement).closest("button") != null,
      },
      cellRenderer: (p: ICellRendererParams<Linha>) =>
        p.data && (
          <div className="flex h-full items-center gap-2">
            <span className="min-w-16 truncate" title={p.data.titulo}>
              {p.data.titulo}
            </span>
            {p.data.semEfeito && (
              <>
                <Badge variant="secondary" className="shrink-0">
                  Sem efeito
                </Badge>
                <Button
                  size="icon-xs"
                  variant="ghost"
                  className="shrink-0"
                  title="Voltar para a lista (desfaz o sem efeito)"
                  aria-label={`Voltar ${p.data.titulo} para a lista`}
                  onClick={() => definirSemEfeito([p.data!.chave], false)}
                >
                  <Undo2 />
                </Button>
              </>
            )}
            {p.data.assinatura && (
              <Badge
                variant="outline"
                className="shrink-0 font-normal"
                title={`Cobrança da assinatura "${p.data.assinatura.descricao}": importa vinculada a ela, na competência do vencimento (${p.data.assinatura.competencia.slice(5)}/${p.data.assinatura.competencia.slice(0, 4)}).`}
              >
                <Repeat aria-hidden />
                {p.data.assinatura.descricao}
              </Badge>
            )}
            {p.data.parcela && (
              <Badge variant="outline" className="shrink-0 font-normal">
                {p.data.parcela}
              </Badge>
            )}
            {p.data.jaImportado && (
              <Badge variant="secondary" className="shrink-0">
                {p.data.conciliado ? "Conciliado" : p.data.importadoAVista ? "Compra já importada à vista" : "Já importado"}
              </Badge>
            )}
            {NATUREZA[p.data.natureza] && (
              <Badge variant="outline" className="shrink-0">
                {NATUREZA[p.data.natureza]}
              </Badge>
            )}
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
        p.data && !inativa(p.data) && p.data.conciliaveis.length > 0 ? (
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
      colId: "noCaixa",
      headerName: "Caixa",
      headerTooltip: "Adicionar também ao fluxo de caixa",
      width: 80,
      // O valor faz a grade redesenhar a célula quando a opção geral muda.
      valueGetter: (p) => (p.data ? vaiParaCaixa(p.data) : null),
      cellRendererParams: {
        suppressMouseEventHandling: (p: SuppressMouseEventHandlingParams) =>
          (p.event.target as HTMLElement).closest("[role=checkbox]") != null,
      },
      cellRenderer: (p: ICellRendererParams<Linha>) =>
        p.data && !inativa(p.data) ? (
          <div className="flex h-full items-center justify-center">
            <Checkbox
              checked={vaiParaCaixa(p.data)}
              aria-label={`Adicionar ${p.data.titulo} ao fluxo de caixa`}
              onCheckedChange={(v) => alternarNoCaixa(p.data!.chave, v === true)}
            />
          </div>
        ) : null,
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
        p.data?.compra && !inativa(p.data) ? (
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
      editable: (p) => !!p.data && !inativa(p.data),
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
      editable: (p) => !!p.data && !inativa(p.data),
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
      if (n.data && n.data.natureza === "normal" && !inativa(n.data) && !n.data.conciliaveis.length)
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
          noCaixa: vaiParaCaixa(l),
        })),
      });
      if (!r.ok) return void toast.error(r.erro);
      onImportado?.();
      const { importados, completados, caixa } = r.dados;
      const titulo = [
        `${importados} lançamento(s) importado(s).`,
        completados ? `${completados} assinatura(s) já lançada(s) completada(s) com a cobrança.` : "",
      ].filter(Boolean).join(" ");
      if (!caixa) return void toast.success(titulo);
      const repetidos = caixa.jaExistiam
        ? `${caixa.jaExistiam} já ${caixa.jaExistiam === 1 ? "estava" : "estavam"} no caixa.`
        : "";
      toast.success(titulo, {
        description: `${caixa.adicionados} ${caixa.adicionados === 1 ? "adicionado" : "adicionados"} ao fluxo de caixa. ${repetidos}`.trim(),
        action: { label: "Ver no caixa", onClick: () => router.push(`/caixa?mes=${caixa.mes}`) },
      });
    });
  }

  const resumo = useMemo(() => {
    const novos = linhas.filter((l) => !l.jaImportado);
    return {
      conciliaveis: novos.filter((l) => l.conciliaveis.length > 0).length,
      total: linhas.length,
      visiveis: visiveis.length,
      novos: novos.length,
      importados: linhas.length - novos.length,
      somaTotal: somar(visiveis),
      somaSelecionados: somar(linhas.filter((l) => chavesSelecionadas.has(l.chave))),
    };
  }, [linhas, visiveis, chavesSelecionadas]);

  // Caixa do topo: reflete as linhas selecionadas (mista quando só parte vai ao caixa).
  const estadoCaixa = (() => {
    const sel = linhas.filter((l) => chavesSelecionadas.has(l.chave));
    const marcados = sel.filter(vaiParaCaixa).length;
    if (!sel.length) return { checked: noCaixaPadrao, indeterminate: false, marcados };
    return {
      checked: marcados === sel.length,
      indeterminate: marcados > 0 && marcados < sel.length,
      marcados,
    };
  })();

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm text-muted-foreground">
          {resumo.total} lançamento(s) {consulta.busca ? `com “${consulta.busca}”` : ""} no Despezzas ·{" "}
          {resumo.importados} já importado(s){resumo.importados > 0 && !mostrarImportados ? " (ocultos)" : ""}
          {qtdSemEfeito > 0 && ` · ${qtdSemEfeito} sem efeito${mostrarSemEfeito ? "" : " (ocultos)"}`}. Transferências
          e pagamentos de fatura vêm desmarcados.
          {parcelasOcultas > 0 &&
            ` ${parcelasOcultas === 1 ? "1 parcela a partir da 2ª não aparece" : `${parcelasOcultas} parcelas a partir da 2ª não aparecem`}: a compra parcelada é importada pela 1ª parcela.`}
          {resumo.conciliaveis > 0 &&
            (resumo.conciliaveis === 1
              ? " 1 parece já lançado à mão e vem desmarcado: use “Conciliar” para vincular em vez de importar."
              : ` ${resumo.conciliaveis} parecem já lançados à mão e vêm desmarcados: use “Conciliar” para vincular em vez de importar.`)}
          {temParcelas && " Parcelas são importadas como a compra inteira, na data da compra (desmarque “À vista” para importar só a parcela)."}
        </p>
        {resumo.importados > 0 && (
          <Button
            variant="ghost"
            size="sm"
            className="ml-auto"
            aria-pressed={mostrarImportados}
            onClick={() => setMostrarImportados((v) => !v)}
          >
            {mostrarImportados ? <EyeOff /> : <Eye />}
            {mostrarImportados ? "Ocultar já importados" : `Mostrar já importados (${resumo.importados})`}
          </Button>
        )}
        {qtdSemEfeito > 0 && (
          <Button
            variant="ghost"
            size="sm"
            className={cn(!resumo.importados && "ml-auto")}
            aria-pressed={mostrarSemEfeito}
            onClick={() => setMostrarSemEfeito((v) => !v)}
          >
            {mostrarSemEfeito ? <EyeOff /> : <Eye />}
            {mostrarSemEfeito ? "Ocultar sem efeito" : `Mostrar sem efeito (${qtdSemEfeito})`}
          </Button>
        )}
        <label
          className={cn(
            "flex cursor-pointer items-center gap-2 text-sm",
            !resumo.importados && !qtdSemEfeito && "ml-auto",
          )}
        >
          <Checkbox
            checked={estadoCaixa.checked}
            indeterminate={estadoCaixa.indeterminate}
            onCheckedChange={(v) => definirNoCaixaGeral(estadoCaixa.indeterminate ? true : v)}
          />
          Adicionar também ao fluxo de caixa
          {estadoCaixa.indeterminate && (
            <span className="text-muted-foreground">
              ({estadoCaixa.marcados} de {selecionados})
            </span>
          )}
        </label>
        <Button
          variant="outline"
          disabled={pendente || selecionados === 0}
          title="Não importar e esconder nas próximas consultas"
          onClick={() => definirSemEfeito([...chavesSelecionadas], true)}
        >
          <Ban /> Sem efeito
        </Button>
        <Button disabled={pendente || selecionados === 0} onClick={importar}>
          <Download /> Importar {selecionados > 0 ? `${selecionados} selecionado(s)` : ""}
        </Button>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <QuadroSoma titulo={`Selecionados (${selecionados})`} soma={resumo.somaSelecionados} destaque />
        <QuadroSoma titulo={`Total da lista (${resumo.visiveis})`} soma={resumo.somaTotal} />
      </div>
      <DataGrid<Linha>
        ref={grid}
        className="min-h-80 flex-1"
        rowData={visiveis}
        columnDefs={colunas}
        getRowId={(p) => p.data.chave}
        rowSelection={{
          mode: "multiRow",
          isRowSelectable: (n) => !!n.data && !inativa(n.data),
          enableClickSelection: false,
        }}
        onFirstDataRendered={preSelecionar}
        onSelectionChanged={(e) => setChavesSelecionadas(new Set(e.api.getSelectedRows().map((l) => l.chave)))}
        onCellValueChanged={(e) =>
          setLinhas((prev) => prev.map((l) => (l.chave === e.data.chave ? { ...e.data } : l)))
        }
        getRowStyle={(p) => (p.data && inativa(p.data) ? { opacity: 0.55 } : undefined)}
        onRowDataUpdated={(e) =>
          // Conciliado nesta tela: não pode continuar selecionado para importar.
          e.api.forEachNode((n) => n.data && inativa(n.data) && n.isSelected() && n.setSelected(false))
        }
        overlayNoRowsTemplate={
          resumo.total > 0
            ? "Todos os lançamentos já foram importados. Use “Mostrar já importados” para vê-los."
            : consulta.busca || consulta.origem || consulta.tipoOrigem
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
