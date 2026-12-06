"use client";

import { useMemo, useState, useTransition } from "react";
import { ChevronDown, Pencil, Plus, Repeat, Tag, X } from "lucide-react";
import { toast } from "sonner";
import type { ColDef, ICellRendererParams, SuppressMouseEventHandlingParams } from "ag-grid-community";
import { DataGrid } from "@/components/data-grid";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { OpcaoCategoria } from "@/lib/categorias/tipos";
import { formatarCompetencia, formatarData } from "@/lib/datas";
import { formatarBRL } from "@/lib/format";
import { alternarPago } from "@/lib/lancamentos/actions";
import type { LancamentoLinha, VisaoMes } from "@/lib/lancamentos/tipos";
import { cn } from "@/lib/utils";
import { LancamentoSheet, type LancamentoEmEdicao } from "./lancamento-sheet";

type FiltroTipo = "todos" | "receita" | "despesa";
type FiltroStatus = "todos" | "pendente" | "pago";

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

export function LancamentosView({
  visao,
  lancamentos,
  categorias,
  tagsExistentes,
  dataPadrao,
}: {
  visao: VisaoMes;
  lancamentos: LancamentoLinha[];
  categorias: OpcaoCategoria[];
  tagsExistentes: string[];
  dataPadrao: string;
}) {
  const [editando, setEditando] = useState<LancamentoEmEdicao>();
  const [tipo, setTipo] = useState<FiltroTipo>("todos");
  const [status, setStatus] = useState<FiltroStatus>("todos");
  const [categoriaId, setCategoriaId] = useState("todas");
  const [busca, setBusca] = useState("");
  const [tagsFiltro, setTagsFiltro] = useState<string[]>([]);
  const [, startTransition] = useTransition();

  // Categorias oferecidas no filtro: as do tipo escolhido.
  const opcoesCategoria = useMemo(
    () => categorias.filter((c) => tipo === "todos" || c.tipo === tipo),
    [categorias, tipo],
  );
  const itensCategoria = useMemo(
    () => ({
      todas: "Todas as categorias",
      ...Object.fromEntries(categorias.map((c) => [String(c.id), c.nome])),
    }),
    [categorias],
  );

  function trocarTipo(novo: FiltroTipo) {
    setTipo(novo);
    const atual = categorias.find((c) => String(c.id) === categoriaId);
    if (atual && novo !== "todos" && atual.tipo !== novo) setCategoriaId("todas");
  }

  // Tags presentes nos lançamentos do mês (as do filtro continuam visíveis).
  const tagsDoMes = useMemo(
    () =>
      [...new Set([...lancamentos.flatMap((l) => l.tags), ...tagsFiltro])].sort((a, b) =>
        a.localeCompare(b, "pt-BR"),
      ),
    [lancamentos, tagsFiltro],
  );

  const alternarTagFiltro = (t: string) =>
    setTagsFiltro((atual) => (atual.includes(t) ? atual.filter((x) => x !== t) : [...atual, t]));

  // Filtros de categoria e tags valem também para os totais; tipo/status só para a lista.
  // Com várias tags, mostra o que tiver qualquer uma delas.
  const daCategoria = useMemo(
    () =>
      lancamentos.filter(
        (l) =>
          (categoriaId === "todas" || String(l.categoriaId) === categoriaId) &&
          (!tagsFiltro.length || l.tags.some((t) => tagsFiltro.includes(t))),
      ),
    [lancamentos, categoriaId, tagsFiltro],
  );

  const linhas = useMemo(
    () =>
      daCategoria.filter(
        (l) =>
          (tipo === "todos" || l.tipo === tipo) &&
          (status === "todos" || (status === "pago") === l.pago),
      ),
    [daCategoria, tipo, status],
  );

  const totais = useMemo(() => {
    const t = { receitas: 0, despesas: 0, pendente: 0 };
    for (const l of daCategoria) {
      if (l.tipo === "receita") t.receitas += l.valor;
      else {
        t.despesas += l.valor;
        if (!l.pago) t.pendente += l.valor;
      }
    }
    return t;
  }, [daCategoria]);

  function marcarPago(l: LancamentoLinha, pago: boolean) {
    startTransition(async () => {
      const r = await alternarPago(l.id, pago);
      if (!r.ok) toast.error(r.erro);
    });
  }

  const ignorarCliqueEmControles = {
    suppressMouseEventHandling: (p: SuppressMouseEventHandlingParams) =>
      (p.event.target as HTMLElement).closest("button,[role=checkbox]") != null,
  };

  const colunas: ColDef<LancamentoLinha>[] = [
    {
      field: "pago",
      headerName: "Pago",
      width: 80,
      cellRendererParams: ignorarCliqueEmControles,
      cellRenderer: (p: ICellRendererParams<LancamentoLinha>) =>
        p.data && (
          <div className="flex h-full items-center justify-center">
            <Checkbox
              checked={p.data.pago}
              aria-label={p.data.tipo === "receita" ? "Recebido" : "Pago"}
              onCheckedChange={(v) => marcarPago(p.data!, v === true)}
            />
          </div>
        ),
    },
    {
      field: "data",
      headerName: "Data",
      width: 170,
      sort: "asc",
      valueFormatter: (p) => (p.value ? formatarData(p.value) : ""),
      cellRenderer: (p: ICellRendererParams<LancamentoLinha>) =>
        p.data && (
          <div className="flex h-full items-center gap-2">
            <span>{p.valueFormatted}</span>
            {p.data.competencia !== p.data.data.slice(0, 7) && (
              <Badge
                variant="outline"
                className="font-normal"
                title="Competência diferente do mês da data"
              >
                comp. {formatarCompetencia(p.data.competencia)}
              </Badge>
            )}
          </div>
        ),
    },
    {
      field: "descricao",
      headerName: "Descrição",
      flex: 1,
      minWidth: 200,
      cellRenderer: (p: ICellRendererParams<LancamentoLinha>) =>
        p.data && (
          <div className="flex h-full items-center gap-2">
            <span className="truncate">{p.data.descricao}</span>
            {p.data.recorrente && (
              <Badge variant="outline" className="gap-1 font-normal" title="Recorrente">
                <Repeat className="size-3" />
                {p.data.parcela}/{p.data.totalParcelas}
              </Badge>
            )}
          </div>
        ),
    },
    { field: "categoriaNome", headerName: "Categoria", width: 170 },
    {
      field: "tags",
      headerName: "Tags",
      width: 200,
      sortable: false,
      // Texto para a busca rápida encontrar também pelas tags.
      getQuickFilterText: (p) => p.data?.tags.join(" ") ?? "",
      cellRendererParams: ignorarCliqueEmControles,
      cellRenderer: (p: ICellRendererParams<LancamentoLinha>) =>
        p.data && (
          <div className="flex h-full items-center gap-1 overflow-hidden">
            {p.data.tags.map((t) => (
              <button
                key={t}
                type="button"
                title={tagsFiltro.includes(t) ? `Tirar "${t}" do filtro` : `Filtrar por "${t}"`}
                onClick={() => alternarTagFiltro(t)}
              >
                <Badge
                  variant={tagsFiltro.includes(t) ? "default" : "secondary"}
                  className="cursor-pointer font-normal"
                >
                  {t}
                </Badge>
              </button>
            ))}
          </div>
        ),
    },
    {
      field: "tipo",
      headerName: "Tipo",
      width: 110,
      valueFormatter: (p) => (p.value === "receita" ? "Receita" : "Despesa"),
    },
    {
      field: "valor",
      headerName: "Valor",
      width: 140,
      type: "rightAligned",
      valueFormatter: (p) =>
        p.data ? `${p.data.tipo === "receita" ? "+" : "−"} ${formatarBRL(p.value ?? 0)}` : "",
      cellClass: "tabular-nums",
    },
    {
      colId: "acoes",
      headerName: "",
      width: 64,
      sortable: false,
      cellRendererParams: ignorarCliqueEmControles,
      cellRenderer: (p: ICellRendererParams<LancamentoLinha>) => (
        <div className="flex h-full items-center">
          <Button size="icon-sm" variant="ghost" title="Editar" onClick={() => setEditando(p.data)}>
            <Pencil />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          ["Receitas", totais.receitas],
          ["Despesas", totais.despesas],
          ["Saldo", totais.receitas - totais.despesas],
          ["Despesas a pagar", totais.pendente],
        ].map(([rotulo, valor]) => (
          <div key={rotulo} className="rounded-xl border p-3">
            <dt className="text-xs text-muted-foreground">{rotulo}</dt>
            <dd className="text-lg font-semibold tabular-nums">{formatarBRL(valor as number)}</dd>
          </div>
        ))}
      </dl>

      <div className="flex flex-wrap items-center gap-2">
        <Segmentos
          rotulo="Tipo"
          valor={tipo}
          onChange={trocarTipo}
          opcoes={[["todos", "Todos"], ["receita", "Receitas"], ["despesa", "Despesas"]]}
        />
        <Segmentos
          rotulo="Status"
          valor={status}
          onChange={setStatus}
          opcoes={[["todos", "Todos"], ["pendente", "Pendentes"], ["pago", "Pagos"]]}
        />
        <Select
          items={itensCategoria}
          value={categoriaId}
          onValueChange={(v) => setCategoriaId(String(v ?? "todas"))}
        >
          <SelectTrigger size="sm" className="w-52" aria-label="Categoria">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="todas">Todas as categorias</SelectItem>
            {(["receita", "despesa"] as const).map((t) => {
              const grupo = opcoesCategoria.filter((c) => c.tipo === t);
              if (!grupo.length) return null;
              return (
                <SelectGroup key={t}>
                  <SelectLabel>{t === "receita" ? "Receitas" : "Despesas"}</SelectLabel>
                  {grupo.map((c) => (
                    <SelectItem key={c.id} value={String(c.id)}>
                      {c.nome}
                    </SelectItem>
                  ))}
                </SelectGroup>
              );
            })}
          </SelectContent>
        </Select>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button variant="outline" size="sm" className={cn(tagsFiltro.length && "border-primary")}>
                <Tag />
                {tagsFiltro.length === 0
                  ? "Tags"
                  : tagsFiltro.length === 1
                    ? tagsFiltro[0]
                    : `${tagsFiltro.length} tags`}
                <ChevronDown className="opacity-60" />
              </Button>
            }
          />
          <DropdownMenuContent className="w-56">
            {tagsDoMes.length === 0 ? (
              <DropdownMenuItem disabled>Nenhum lançamento com tag neste mês</DropdownMenuItem>
            ) : (
              tagsDoMes.map((t) => (
                <DropdownMenuCheckboxItem
                  key={t}
                  checked={tagsFiltro.includes(t)}
                  onCheckedChange={() => alternarTagFiltro(t)}
                  closeOnClick={false}
                >
                  {t}
                </DropdownMenuCheckboxItem>
              ))
            )}
            {tagsFiltro.length > 0 && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => setTagsFiltro([])}>
                  <X /> Limpar filtro de tags
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
        <Input
          placeholder="Buscar…"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          className="h-8 w-48"
        />
        <Button className="ml-auto" onClick={() => setEditando({})}>
          <Plus /> Novo lançamento
        </Button>
      </div>

      <DataGrid<LancamentoLinha>
        className="h-[calc(100svh-17rem)] min-h-80"
        rowData={linhas}
        columnDefs={colunas}
        quickFilterText={busca}
        getRowId={(p) => String(p.data.id)}
        onRowDoubleClicked={(e) => setEditando(e.data)}
        overlayNoRowsTemplate={
          visao === "data" ? "Nenhum lançamento com data neste mês." : "Nenhum lançamento com competência neste mês."
        }
      />

      <LancamentoSheet
        lancamento={editando}
        categorias={categorias}
        tagsExistentes={tagsExistentes}
        dataPadrao={dataPadrao}
        onClose={() => setEditando(undefined)}
      />
    </div>
  );
}
