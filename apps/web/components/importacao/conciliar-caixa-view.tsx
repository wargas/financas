"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Ban, Eye, EyeOff, Landmark, Undo2 } from "lucide-react";
import { toast } from "sonner";
import type { AgGridReact } from "ag-grid-react";
import type {
  ColDef,
  FirstDataRenderedEvent,
  ICellRendererParams,
  SuppressMouseEventHandlingParams,
} from "ag-grid-community";
import { DataGrid } from "@/components/data-grid";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { competenciaDe, formatarCompetencia, formatarData } from "@financas/core/datas";
import { formatarBRL } from "@financas/core/format";
import {
  desfazerNoCaixa,
  lancarNoCaixa,
  semEfeitoNoCaixa,
  type FiltrosConsulta,
} from "@/lib/importacao/actions";
import type {
  ConsultaImportacao,
  ItemCaixa,
  SituacaoCaixa,
} from "@financas/core/importacao/tipos";

/** `deslocamento`: competência em meses a partir do mês da data (0 = mesmo mês). */
type Linha = ItemCaixa & { deslocamento: number };

const NATUREZA: Record<ItemCaixa["natureza"], string | null> = {
  normal: null,
  transferencia: "Transferência",
  fatura: "Pagamento de fatura",
  saldo_anterior: "Saldo anterior",
};

const SITUACAO: Record<SituacaoCaixa, { rotulo: string; desfazer: string }> = {
  criado: { rotulo: "No caixa", desfazer: "Tirar do fluxo de caixa" },
  vinculado: {
    rotulo: "Vinculado ao caixa",
    desfazer: "Desfazer o vínculo (a movimentação continua no caixa)",
  },
  fatura: {
    rotulo: "Fatura já no caixa",
    desfazer: "Desfazer o vínculo com a fatura exportada",
  },
  sem_efeito: {
    rotulo: "Sem efeito no caixa",
    desfazer: "Voltar para a lista (desfaz o sem efeito)",
  },
};

const sinal = (l: { tipo: string }) => (l.tipo === "receita" ? "+" : "−");
const plural = (n: number, um: string, varios: string) =>
  `${n} ${n === 1 ? um : varios}`;

/**
 * Conciliação do fluxo de caixa: as transações escolhidas viram movimentações do
 * caixa (sem lançamento); as que já estão lá são vinculadas em vez de repetidas.
 */
export function ConciliarCaixaView({
  consulta,
  filtros,
  itens,
  onAtualizar,
}: {
  consulta: ConsultaImportacao;
  filtros: FiltrosConsulta;
  itens: ItemCaixa[];
  /** Busca de novo depois de mudar algo. */
  onAtualizar: () => void;
}) {
  const grid = useRef<AgGridReact<Linha>>(null);
  const router = useRouter();
  const [pendente, startTransition] = useTransition();
  const [linhas, setLinhas] = useState<Linha[]>(() =>
    itens.map((i) => ({ ...i, deslocamento: 0 })),
  );
  const [selecionadas, setSelecionadas] = useState<Linha[]>([]);
  const [mostrarNoCaixa, setMostrarNoCaixa] = useState(false);
  const [mostrarSemEfeito, setMostrarSemEfeito] = useState(false);

  const noCaixa = linhas.filter(
    (l) => l.situacao && l.situacao !== "sem_efeito",
  ).length;
  const semEfeito = linhas.filter((l) => l.situacao === "sem_efeito").length;
  const visiveis = useMemo(
    () =>
      linhas.filter((l) =>
        !l.situacao
          ? true
          : l.situacao === "sem_efeito"
            ? mostrarSemEfeito
            : mostrarNoCaixa,
      ),
    [linhas, mostrarNoCaixa, mostrarSemEfeito],
  );
  const parecidas = linhas.filter((l) => !l.situacao && l.parecida).length;

  function desfazer(l: Linha) {
    startTransition(async () => {
      const r = await desfazerNoCaixa([l.chave]);
      if (!r.ok) return void toast.error(r.erro);
      toast.success(
        l.situacao === "criado"
          ? "Tirado do fluxo de caixa"
          : l.situacao === "sem_efeito"
            ? "Voltou para a lista"
            : "Vínculo desfeito",
      );
      onAtualizar();
    });
  }

  function marcarSemEfeito() {
    const chaves = selecionadas.map((l) => l.chave);
    startTransition(async () => {
      const r = await semEfeitoNoCaixa(chaves, true);
      if (!r.ok) return void toast.error(r.erro);
      toast.success(
        `${plural(chaves.length, "transação marcada", "transações marcadas")} sem efeito no caixa`,
        { description: "Fica escondida nas próximas consultas do caixa." },
      );
      onAtualizar();
    });
  }

  function lancar() {
    // Da grade: a competência pode ter mudado depois de selecionar.
    const escolhidas = grid.current?.api.getSelectedRows() ?? [];
    if (!escolhidas.length)
      return void toast.error("Selecione ao menos um lançamento.");
    startTransition(async () => {
      const r = await lancarNoCaixa(filtros, {
        itens: escolhidas.map((l) => ({
          chave: l.chave,
          competencia: competenciaDe(l.data, l.deslocamento),
        })),
      });
      if (!r.ok) return void toast.error(r.erro);
      const { adicionados, vinculados, faturas, jaEstavam, mes } = r.dados;
      const detalhes = [
        vinculados &&
          `${plural(vinculados, "já estava no caixa e foi vinculada", "já estavam no caixa e foram vinculadas")}.`,
        faturas &&
          `${plural(faturas, "era fatura já exportada para o caixa", "eram faturas já exportadas para o caixa")}.`,
        jaEstavam &&
          `${plural(jaEstavam, "já estava conciliada", "já estavam conciliadas")}.`,
      ]
        .filter(Boolean)
        .join(" ");
      toast.success(
        `${plural(adicionados, "movimentação adicionada", "movimentações adicionadas")} ao fluxo de caixa`,
        {
          description: detalhes || undefined,
          action: mes
            ? {
                label: "Ver no caixa",
                onClick: () => router.push(`/caixa?mes=${mes}`),
              }
            : undefined,
        },
      );
      onAtualizar();
    });
  }

  const colunas: ColDef<Linha>[] = [
    {
      field: "data",
      headerName: "Data",
      width: 125,
      valueFormatter: (p) => (p.value ? formatarData(p.value) : ""),
    },
    {
      field: "titulo",
      headerName: "Transação no Despezzas",
      flex: 1,
      minWidth: 240,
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
            {p.data.situacao && (
              <>
                <Badge variant="secondary" className="shrink-0">
                  {SITUACAO[p.data.situacao].rotulo}
                </Badge>
                <Button
                  size="icon-xs"
                  variant="ghost"
                  className="shrink-0"
                  disabled={pendente}
                  title={SITUACAO[p.data.situacao].desfazer}
                  aria-label={`${SITUACAO[p.data.situacao].desfazer}: ${p.data.titulo}`}
                  onClick={() => desfazer(p.data!)}
                >
                  <Undo2 />
                </Button>
              </>
            )}
            {p.data.parcela && (
              <Badge variant="outline" className="shrink-0 font-normal">
                {p.data.parcela}
              </Badge>
            )}
            {NATUREZA[p.data.natureza] && (
              <Badge variant="outline" className="shrink-0">
                {NATUREZA[p.data.natureza]}
              </Badge>
            )}
            {p.data.lancamento && (
              <Badge
                variant="outline"
                className="shrink-0 font-normal text-muted-foreground"
                title="Também importada nos lançamentos"
              >
                Nos lançamentos
              </Badge>
            )}
          </div>
        ),
    },
    { field: "origem", headerName: "Conta / cartão", width: 170 },
    {
      field: "valor",
      headerName: "Valor",
      width: 165,
      type: "rightAligned",
      cellClass: "tabular-nums",
      valueFormatter: (p) =>
        p.data ? `${sinal(p.data)} ${formatarBRL(p.value ?? 0)}` : "",
    },
    {
      colId: "parecida",
      headerName: "Já no caixa?",
      headerTooltip:
        "Movimentação do caixa com o mesmo valor e data próxima: ao lançar, ela é vinculada em vez de repetida",
      width: 240,
      valueGetter: (p) => p.data?.parecida ?? null,
      cellRenderer: (p: ICellRendererParams<Linha>) => {
        const x = p.data && !p.data.situacao ? p.data.parecida : null;
        if (!x) return null;
        const texto = `${x.fatura ? "Fatura exportada: " : ""}${x.descricao} · ${formatarData(x.data)}`;
        return (
          <span className="truncate text-muted-foreground" title={texto}>
            {texto}
          </span>
        );
      },
    },
    {
      field: "deslocamento",
      headerName: "Competência",
      headerTooltip: "Mês de referência da movimentação no caixa",
      width: 130,
      editable: (p) => !!p.data && !p.data.situacao,
      singleClickEdit: true,
      cellEditor: "agSelectCellEditor",
      cellEditorParams: { values: [-2, -1, 0, 1, 2] },
      valueFormatter: (p) =>
        p.data
          ? formatarCompetencia(competenciaDe(p.data.data, p.value ?? 0))
          : "",
      cellClass: (p) => (p.value ? "font-medium" : "text-muted-foreground"),
    },
  ];

  function preSelecionar(e: FirstDataRenderedEvent<Linha>) {
    e.api.forEachNode((n) => {
      const l = n.data;
      // Compras no cartão só saem do caixa no pagamento da fatura; transferências
      // e saldos costumam não mexer no caixa.
      if (
        l &&
        !l.situacao &&
        !l.cartao &&
        (l.natureza === "normal" || l.natureza === "fatura")
      )
        n.setSelected(true);
    });
  }

  const soma = selecionadas.reduce(
    (s, l) => {
      s[l.tipo === "receita" ? "entradas" : "saidas"] += l.valor;
      return s;
    },
    { entradas: 0, saidas: 0 },
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm text-muted-foreground">
          {plural(linhas.length, "transação", "transações")} no Despezzas ·{" "}
          {noCaixa} já no caixa
          {noCaixa > 0 && !mostrarNoCaixa ? " (ocultas)" : ""}
          {semEfeito > 0 &&
            ` · ${semEfeito} sem efeito${mostrarSemEfeito ? "" : " (ocultas)"}`}
          . Compras no cartão, transferências e saldos vêm desmarcados.
          {parecidas > 0 &&
            ` ${plural(parecidas, "parece já estar", "parecem já estar")} no caixa: ao lançar, ${parecidas === 1 ? "é vinculada" : "são vinculadas"} em vez de repetidas.`}
        </p>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {noCaixa > 0 && (
            <Button
              variant="ghost"
              size="sm"
              aria-pressed={mostrarNoCaixa}
              onClick={() => setMostrarNoCaixa((v) => !v)}
            >
              {mostrarNoCaixa ? <EyeOff /> : <Eye />}
              {mostrarNoCaixa
                ? "Ocultar já no caixa"
                : `Mostrar já no caixa (${noCaixa})`}
            </Button>
          )}
          {semEfeito > 0 && (
            <Button
              variant="ghost"
              size="sm"
              aria-pressed={mostrarSemEfeito}
              onClick={() => setMostrarSemEfeito((v) => !v)}
            >
              {mostrarSemEfeito ? <EyeOff /> : <Eye />}
              {mostrarSemEfeito
                ? "Ocultar sem efeito"
                : `Mostrar sem efeito (${semEfeito})`}
            </Button>
          )}
          <Button
            variant="outline"
            disabled={pendente || !selecionadas.length}
            title="Não mexe no caixa: esconder nas próximas consultas"
            onClick={marcarSemEfeito}
          >
            <Ban /> Sem efeito
          </Button>
          <Button disabled={pendente || !selecionadas.length} onClick={lancar}>
            <Landmark /> Lançar no caixa
            {selecionadas.length ? ` (${selecionadas.length})` : ""}
          </Button>
        </div>
      </div>
      <p className="text-sm tabular-nums">
        <span className="text-muted-foreground">Selecionadas: </span>+{" "}
        {formatarBRL(soma.entradas)}{" "}
        <span className="text-muted-foreground">·</span> −{" "}
        {formatarBRL(soma.saidas)}
      </p>
      <DataGrid<Linha>
        ref={grid}
        className="min-h-80 flex-1"
        rowData={visiveis}
        columnDefs={colunas}
        getRowId={(p) => p.data.chave}
        rowSelection={{
          mode: "multiRow",
          isRowSelectable: (n) => !!n.data && !n.data.situacao,
          enableClickSelection: false,
        }}
        onFirstDataRendered={preSelecionar}
        onSelectionChanged={(e) => setSelecionadas(e.api.getSelectedRows())}
        onCellValueChanged={(e) =>
          setLinhas((prev) =>
            prev.map((l) => (l.chave === e.data.chave ? { ...e.data } : l)),
          )
        }
        getRowStyle={(p) => (p.data?.situacao ? { opacity: 0.55 } : undefined)}
        overlayNoRowsTemplate={
          linhas.length
            ? "Tudo deste período já está conciliado com o caixa."
            : consulta.busca || consulta.origem || consulta.tipoOrigem
              ? "Nenhuma transação com esses filtros no Despezzas."
              : "Nenhuma transação neste período no Despezzas."
        }
      />
    </div>
  );
}
