"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  CalendarClock,
  ChevronsDownUp,
  ChevronsUpDown,
  CircleSlash,
  Banknote,
  CreditCard,
  Group,
  Loader2,
  Plus,
  CloudDownload,
  Landmark,
  Merge,
  Repeat,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type {
  ColDef,
  ICellRendererParams,
  SuppressMouseEventHandlingParams,
} from "ag-grid-community";
import type { AgGridReact } from "ag-grid-react";
import { DataGrid } from "@/components/data-grid";
import {
  AcoesLancamento,
  rotuloOrigem,
} from "@/components/lancamentos/acoes-lancamento";
import { ConciliarDialog } from "@/components/lancamentos/conciliar-dialog";
import { CabecalhoGrupo } from "@/components/lancamentos/cabecalho-grupo";
import type { MetaDoPeriodo } from "@financas/core/planejamento/tipos";
import {
  AGRUPAMENTOS_ROTULO,
  agruparLancamentos,
  chaveGrupo,
  type Agrupamento,
  type GrupoLancamentos,
} from "@financas/core/lancamentos/agrupar";
import { desfazerConciliacao as desfazerConciliacaoAction } from "@/lib/importacao/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { OpcaoCategoria } from "@financas/core/categorias/tipos";
import { formatarCompetencia, formatarData } from "@financas/core/datas";
import { formatarBRL } from "@financas/core/format";
import {
  alterarCategoriaEmLote,
  definirOrigemEmLote,
  alterarTagsEmLote,
  alternarPago,
  definirSemEfeitoEmLote,
  excluirEmLote,
} from "@/lib/lancamentos/actions";
import {
  chaveTag,
  FORMAS_PAGAMENTO_ROTULO,
  nomeDaOrigem,
  TAG_MAX_CARACTERES,
  type LancamentoLinha,
  type OrigemLancamento,
  type VisaoMes,
} from "@financas/core/lancamentos/tipos";
import {
  gravarFiltros,
  type FiltroOrigem,
  type FiltroPagamento,
  type FiltroStatus,
  type FiltroTipo,
  type FiltrosLancamentos,
} from "@financas/core/lancamentos/url";
import { cn } from "@/lib/utils";
import { useIsMobile } from "@/hooks/use-mobile";
import { LancamentoSheet, type LancamentoEmEdicao } from "./lancamento-sheet";
import { ListaCards } from "./lista-cards";
import { somarMesesFatura } from "@financas/core/faturas/ciclo";
import { UnificarDialog } from "./unificar-dialog";
import { useAdicionarAoCaixa } from "./use-adicionar-caixa";

/** Linha de cabeçalho de grupo na grade (ocupa a largura toda). */
type LinhaGrupo = { id: string; grupo: GrupoLancamentos };
const ehGrupo = (d: unknown): d is LinhaGrupo =>
  typeof d === "object" && d !== null && "grupo" in d;

/** Seção do painel de filtros: título (com uma ação opcional à direita) e o controle. */
function SecaoFiltro({
  titulo,
  acao,
  children,
}: {
  titulo: string;
  acao?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-medium text-muted-foreground">{titulo}</h3>
        {acao}
      </div>
      {children}
    </section>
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

/** Filtro por conta ou cartão do Despezzas (ou pelos sem vínculo). */
function FiltroConta({
  valor,
  onChange,
  origens,
  origemPorId,
}: {
  valor: string;
  onChange: (v: string) => void;
  origens: OrigemLancamento[];
  origemPorId: Map<string, OrigemLancamento>;
}) {
  // O Select não aceita "" como valor: "todas" representa o filtro vazio.
  const itens: Record<string, string> = {
    todas: "Todas as contas",
    sem: "Sem conta/cartão",
    ...Object.fromEntries(origens.map((o) => [o.id, o.nome])),
  };
  // Filtro da URL com uma conta que não está mais no Despezzas.
  if (valor && !itens[valor])
    itens[valor] = nomeDaOrigem(valor, origemPorId) ?? valor;
  return (
    <Select
      items={itens}
      value={valor || "todas"}
      onValueChange={(v) => onChange(!v || v === "todas" ? "" : String(v))}
    >
      <SelectTrigger
        size="sm"
        aria-label="Conta ou cartão"
        className={cn("max-w-56 gap-1.5", valor && "border-primary")}
      >
        <Landmark className="size-4 text-muted-foreground" />
        <SelectValue className="truncate" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="todas">Todas as contas</SelectItem>
        {(["conta", "cartao"] as const).map((tipo) => {
          const grupo = origens.filter((o) => o.tipo === tipo);
          if (!grupo.length) return null;
          return (
            <SelectGroup key={tipo}>
              <SelectLabel>
                {tipo === "conta" ? "Contas" : "Cartões"}
              </SelectLabel>
              {grupo.map((o) => (
                <SelectItem key={o.id} value={o.id}>
                  {o.nome}
                </SelectItem>
              ))}
            </SelectGroup>
          );
        })}
        <SelectSeparator />
        <SelectItem value="sem">Sem conta/cartão</SelectItem>
      </SelectContent>
    </Select>
  );
}

/**
 * Filtro por fatura do cartão escolhido em Conta: em vez dos meses, a lista traz as
 * compras dessa fatura. As opções vão de um ano antes a seis meses depois da fatura
 * aberta (ou do mês atual).
 */
function FiltroFatura({
  valor,
  onChange,
  aberta,
}: {
  valor: string;
  onChange: (v: string) => void;
  /** Fatura aberta do cartão (YYYY-MM), se conhecida. */
  aberta: string | null | undefined;
}) {
  const centro = aberta ?? new Date().toISOString().slice(0, 7);
  const meses = Array.from({ length: 19 }, (_, i) =>
    somarMesesFatura(centro, 6 - i),
  );
  if (valor && !meses.includes(valor)) meses.push(valor);
  meses.sort().reverse();
  const itens: Record<string, string> = {
    todas: "Todas as faturas",
    ...Object.fromEntries(
      meses.map((m) => [
        m,
        `Fatura ${formatarCompetencia(m)}${m === aberta ? " (aberta)" : ""}`,
      ]),
    ),
  };
  return (
    <Select
      items={itens}
      value={valor || "todas"}
      onValueChange={(v) => onChange(!v || v === "todas" ? "" : String(v))}
    >
      <SelectTrigger
        size="sm"
        aria-label="Fatura do cartão"
        className={cn("gap-1.5", valor && "border-primary")}
      >
        <CreditCard className="size-4 text-muted-foreground" />
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="todas">Todas as faturas</SelectItem>
        <SelectSeparator />
        {meses.map((m) => (
          <SelectItem key={m} value={m}>
            {itens[m]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function LancamentosView({
  visao,
  varios = false,
  lancamentos,
  categorias,
  tagsExistentes,
  origens,
  dataPadrao,
  filtros,
  metas,
}: {
  visao: VisaoMes;
  /** Mais de um mês selecionado: mostra a competência de cada lançamento. */
  varios?: boolean;
  lancamentos: LancamentoLinha[];
  categorias: OpcaoCategoria[];
  tagsExistentes: string[];
  /** Contas e cartões do Despezzas (para o vínculo, o filtro e o agrupamento). */
  origens: OrigemLancamento[];
  dataPadrao: string;
  /** Filtros vindos da URL (mantidos ao trocar de mês ou de visão). */
  filtros: FiltrosLancamentos;
  /** Meta e realizado de cada categoria nos meses da tela (agrupado por categoria). */
  metas: Record<number, MetaDoPeriodo>;
}) {
  const [editando, setEditando] = useState<LancamentoEmEdicao>();
  const vazioPeriodo = filtros.fatura
    ? "Nenhuma compra no app nesta fatura."
    : `Nenhum lançamento com ${visao === "data" ? "data" : "competência"} ${
        varios ? "nos meses selecionados" : "neste mês"
      }.`;
  const [tipo, setTipo] = useState<FiltroTipo>(filtros.tipo);
  const [status, setStatus] = useState<FiltroStatus>(filtros.status);
  const [origem, setOrigem] = useState<FiltroOrigem>(filtros.origem);
  const [pagamento, setPagamento] = useState<FiltroPagamento>(
    filtros.pagamento,
  );
  const [conta, setConta] = useState(filtros.conta);
  // A fatura muda os lançamentos carregados: trocar recarrega a página.
  const { fatura } = filtros;
  const router = useRouter();
  const [, startNavegar] = useTransition();
  function irParaFatura(novaConta: string, novaFatura: string) {
    const params = new URLSearchParams(window.location.search);
    if (novaConta) params.set("conta", novaConta);
    else params.delete("conta");
    if (novaFatura) params.set("fatura", novaFatura);
    else params.delete("fatura");
    startNavegar(() =>
      router.push(`/lancamentos?${params.toString().replaceAll("%2C", ",")}`),
    );
  }
  /** Volta todos os filtros do painel ao padrão (a busca fica). */
  function limparFiltros() {
    setTipo("todos");
    setStatus("todos");
    setOrigem("todos");
    setPagamento("todos");
    setConta("");
    setCategoriasFiltro([]);
    setTagsFiltro([]);
    // A fatura muda os lançamentos carregados: sair dela recarrega os meses.
    if (fatura) irParaFatura("", "");
  }
  const [agrupar, setAgrupar] = useState<Agrupamento>(filtros.agrupar);
  const origemPorId = useMemo(
    () => new Map(origens.map((o) => [o.id, o])),
    [origens],
  );
  const [recolhidos, setRecolhidos] = useState<Set<string>>(new Set());
  const alternarGrupo = (chave: string) =>
    setRecolhidos((atual) => {
      const novo = new Set(atual);
      if (!novo.delete(chave)) novo.add(chave);
      return novo;
    });
  const [categoriasFiltro, setCategoriasFiltro] = useState<string[]>(
    filtros.categoriaIds,
  );
  const alternarCategoriaFiltro = (id: string) =>
    setCategoriasFiltro((atual) =>
      atual.includes(id) ? atual.filter((x) => x !== id) : [...atual, id],
    );
  const [busca, setBusca] = useState(filtros.busca);
  const [tagsFiltro, setTagsFiltro] = useState<string[]>(filtros.tags);
  const [filtrosAbertos, setFiltrosAbertos] = useState(false);
  // Quantos filtros do painel estão aplicados (a busca fica fora, na barra).
  const filtrosAtivos = [
    tipo !== "todos",
    status !== "todos",
    origem !== "todos",
    pagamento !== "todos",
    !!conta,
    !!filtros.fatura,
    categoriasFiltro.length > 0,
    tagsFiltro.length > 0,
  ].filter(Boolean).length;

  // Leva os filtros para a URL: assim continuam ao trocar de mês/visão e ao recarregar.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    gravarFiltros(params, {
      tipo,
      status,
      origem,
      pagamento,
      conta,
      fatura,
      agrupar,
      categoriaIds: categoriasFiltro,
      tags: tagsFiltro,
      busca: busca.trim(),
    });
    const nova = `?${params.toString().replaceAll("%2C", ",")}`;
    if (decodeURIComponent(nova) !== decodeURIComponent(window.location.search))
      window.history.replaceState(null, "", nova);
  }, [
    tipo,
    status,
    origem,
    pagamento,
    conta,
    fatura,
    agrupar,
    categoriasFiltro,
    tagsFiltro,
    busca,
  ]);
  const [, startTransition] = useTransition();
  const grid = useRef<AgGridReact<LancamentoLinha>>(null);
  const [selecionadosIds, setSelecionadosIds] = useState<number[]>([]);
  // No celular a grade dá lugar a uma lista de cartões (mesma seleção e ações).
  const celular = useIsMobile();
  const [categoriaLote, setCategoriaLote] = useState("");
  const [origemLote, setOrigemLote] = useState("");
  const [aplicandoOrigem, startOrigem] = useTransition();
  const [aplicando, startAplicar] = useTransition();
  const [tagLote, setTagLote] = useState("");
  const [alterandoTags, startTags] = useTransition();
  const [excluindo, startExcluir] = useTransition();
  const [adicionandoCaixa, adicionarAoCaixa] = useAdicionarAoCaixa();
  const [conciliando, setConciliando] = useState<LancamentoLinha | null>(null);
  const [unificarAberto, setUnificarAberto] = useState(false);

  // Categorias oferecidas no filtro: as do tipo escolhido.
  const opcoesCategoria = useMemo(
    () => categorias.filter((c) => tipo === "todos" || c.tipo === tipo),
    [categorias, tipo],
  );

  function trocarTipo(novo: FiltroTipo) {
    setTipo(novo);
    // Categorias marcadas do outro tipo saem do filtro.
    if (novo !== "todos")
      setCategoriasFiltro((atual) =>
        atual.filter(
          (id) => categorias.find((c) => String(c.id) === id)?.tipo === novo,
        ),
      );
  }

  // Tags presentes nos lançamentos do mês (as do filtro continuam visíveis).
  const tagsDoMes = useMemo(
    () =>
      [...new Set([...lancamentos.flatMap((l) => l.tags), ...tagsFiltro])].sort(
        (a, b) => a.localeCompare(b, "pt-BR"),
      ),
    [lancamentos, tagsFiltro],
  );

  const alternarTagFiltro = (t: string) =>
    setTagsFiltro((atual) =>
      atual.includes(t) ? atual.filter((x) => x !== t) : [...atual, t],
    );

  // Filtros de origem, pagamento, conta, categoria, tags e busca valem também para os totais; tipo/status só para a lista.
  // Com várias tags, mostra o que tiver qualquer uma delas.
  const daCategoria = useMemo(() => {
    // Busca sem diferenciar maiúsculas nem acentos, em descrição, categoria, observação e tags.
    const termo = chaveTag(busca.trim());
    return lancamentos.filter(
      (l) =>
        (origem === "todos" || l.importado === (origem === "importado")) &&
        (pagamento === "todos" || l.formaPagamento === pagamento) &&
        (!conta || (conta === "sem" ? !l.origemId : l.origemId === conta)) &&
        (!categoriasFiltro.length ||
          categoriasFiltro.includes(String(l.categoriaId))) &&
        (!tagsFiltro.length || l.tags.some((t) => tagsFiltro.includes(t))) &&
        (!termo ||
          chaveTag(
            [l.descricao, l.categoriaNome, l.observacao ?? "", ...l.tags].join(
              " ",
            ),
          ).includes(termo)),
    );
  }, [
    lancamentos,
    origem,
    pagamento,
    conta,
    categoriasFiltro,
    tagsFiltro,
    busca,
  ]);

  const linhas = useMemo(
    () =>
      daCategoria.filter(
        (l) =>
          (tipo === "todos" || l.tipo === tipo) &&
          (status === "todos" ||
            (status === "sem_efeito"
              ? l.semEfeito
              : !l.semEfeito && (status === "pago") === l.pago)),
      ),
    [daCategoria, tipo, status],
  );

  const grupos = useMemo(
    () =>
      agrupar === "nenhum"
        ? null
        : agruparLancamentos(linhas, agrupar, origemPorId).map((g) => {
            if (agrupar !== "categoria") return g;
            const m = metas[g.lancamentos[0].categoriaId];
            return { ...g, meta: m?.meta ? m : null };
          }),
    [linhas, agrupar, metas, origemPorId],
  );
  const todosRecolhidos =
    !!grupos?.length && grupos.every((g) => recolhidos.has(g.chave));
  // Na grade, cada grupo vira uma linha de cabeçalho seguida dos seus lançamentos.
  const linhasGrade = useMemo(
    () =>
      grupos
        ? grupos.flatMap((g) => [
            { id: `g:${g.chave}`, grupo: g } as LinhaGrupo,
            ...(recolhidos.has(g.chave) ? [] : g.lancamentos),
          ])
        : linhas,
    [grupos, linhas, recolhidos],
  ) as LancamentoLinha[];

  const totais = useMemo(() => {
    const t = { receitas: 0, despesas: 0, pendente: 0 };
    for (const l of daCategoria) {
      if (l.semEfeito) continue; // fica na lista, fora dos totais
      if (l.tipo === "receita") t.receitas += l.valor;
      else {
        t.despesas += l.valor;
        if (!l.pago) t.pendente += l.valor;
      }
    }
    return t;
  }, [daCategoria]);

  // Busca da lista do celular (na grade, quem filtra é o quickFilter do AG Grid).
  // Seleção para as ações em lote: só o que está visível na lista.
  const selecionados = useMemo(() => {
    const ids = new Set(selecionadosIds);
    return linhas.filter((l) => ids.has(l.id));
  }, [linhas, selecionadosIds]);
  const idsSelecionados = selecionados.map((l) => l.id);

  function limparSelecao() {
    grid.current?.api.deselectAll();
    setSelecionadosIds([]);
  }
  const tiposSelecionados = new Set(selecionados.map((l) => l.tipo));
  const tipoLote = tiposSelecionados.size === 1 ? selecionados[0].tipo : null;
  const opcoesLote = useMemo(
    () => categorias.filter((c) => c.tipo === tipoLote),
    [categorias, tipoLote],
  );
  const itensLote = useMemo(
    () => Object.fromEntries(opcoesLote.map((c) => [String(c.id), c.nome])),
    [opcoesLote],
  );
  const totalSelecionado = selecionados.reduce(
    (s, l) =>
      l.semEfeito ? s : s + (l.tipo === "receita" ? l.valor : -l.valor),
    0,
  );
  const nSemEfeito = selecionados.filter((l) => l.semEfeito).length;
  const [marcandoSemEfeito, startSemEfeito] = useTransition();

  function marcarSemEfeito(valor: boolean) {
    startSemEfeito(async () => {
      const r = await definirSemEfeitoEmLote(idsSelecionados, valor);
      if (!r.ok) return void toast.error(r.erro);
      const n = r.dados.alterados;
      toast.success(
        valor
          ? `${n} ${n === 1 ? "lançamento marcado" : "lançamentos marcados"} como sem efeito`
          : `${n} ${n === 1 ? "lançamento volta" : "lançamentos voltam"} a contar nos totais`,
      );
    });
  }

  // Tags presentes na seleção, com quantos lançamentos selecionados têm cada uma.
  const tagsDaSelecao = useMemo(() => {
    const cont = new Map<string, number>();
    for (const l of selecionados)
      for (const t of l.tags) cont.set(t, (cont.get(t) ?? 0) + 1);
    return [...cont].sort(([a], [b]) => a.localeCompare(b, "pt-BR"));
  }, [selecionados]);

  function alterarTags(alteracao: {
    adicionar?: string[];
    remover?: string[];
  }) {
    startTags(async () => {
      const r = await alterarTagsEmLote(idsSelecionados, alteracao);
      if (!r.ok) return void toast.error(r.erro);
      const n = `${r.dados.alterados} ${r.dados.alterados === 1 ? "lançamento" : "lançamentos"}`;
      toast.success(
        alteracao.adicionar
          ? `Tag "${alteracao.adicionar[0].trim()}" adicionada a ${n}`
          : `Tag "${alteracao.remover![0]}" removida de ${n}`,
      );
      if (alteracao.adicionar) setTagLote("");
    });
  }

  function excluirSelecionados() {
    const n = selecionados.length;
    const daSerie = selecionados.some((l) => l.serieId);
    const msg =
      `Excluir ${n === 1 ? "o lançamento selecionado" : `os ${n} lançamentos selecionados`}? Isso não pode ser desfeito.` +
      (daSerie
        ? "\n\nDas séries recorrentes, só as parcelas selecionadas serão excluídas."
        : "");
    if (!confirm(msg)) return;
    startExcluir(async () => {
      const r = await excluirEmLote(idsSelecionados);
      if (!r.ok) return void toast.error(r.erro);
      toast.success(
        `${r.dados.excluidos} ${r.dados.excluidos === 1 ? "lançamento excluído" : "lançamentos excluídos"}`,
      );
      limparSelecao();
    });
  }

  function aplicarCategoria() {
    const cat = opcoesLote.find((c) => String(c.id) === categoriaLote);
    if (!cat) return void toast.error("Escolha a categoria");
    startAplicar(async () => {
      const r = await alterarCategoriaEmLote(idsSelecionados, cat.id);
      if (!r.ok) return void toast.error(r.erro);
      toast.success(
        `${r.dados.alterados} ${r.dados.alterados === 1 ? "lançamento movido" : "lançamentos movidos"} para ${cat.nome}`,
      );
      limparSelecao();
      setCategoriaLote("");
    });
  }

  function aplicarOrigem() {
    if (!origemLote) return void toast.error("Escolha a conta ou o cartão");
    const id = origemLote === "nenhuma" ? null : origemLote;
    startOrigem(async () => {
      const r = await definirOrigemEmLote(idsSelecionados, id);
      if (!r.ok) return void toast.error(r.erro);
      const n = r.dados.alterados;
      const qtd = `${n} ${n === 1 ? "lançamento" : "lançamentos"}`;
      toast.success(
        r.dados.origem
          ? `${qtd} em ${r.dados.origem.nome}`
          : `${qtd} sem conta/cartão`,
        r.dados.origem
          ? {
              description:
                r.dados.origem.tipo === "cartao"
                  ? "Forma de pagamento: cartão"
                  : "Forma de pagamento: à vista",
            }
          : undefined,
      );
      limparSelecao();
      setOrigemLote("");
    });
  }

  function desfazerConciliacao(l: LancamentoLinha) {
    if (
      !confirm(
        `Desfazer a conciliação de "${l.descricao}"? Ele volta a ser um lançamento manual e a transação do Despezzas volta a aparecer na importação.`,
      )
    )
      return;
    startTransition(async () => {
      const r = await desfazerConciliacaoAction(l.id);
      if (!r.ok) return void toast.error(r.erro);
      toast.success("Conciliação desfeita");
    });
  }

  function marcarPago(l: LancamentoLinha, pago: boolean) {
    startTransition(async () => {
      const r = await alternarPago(l.id, pago);
      if (!r.ok) toast.error(r.erro);
    });
  }

  const ignorarCliqueEmControles = {
    suppressMouseEventHandling: (p: SuppressMouseEventHandlingParams) =>
      (p.event.target as HTMLElement).closest(
        "button,[role=checkbox],[role=switch]",
      ) != null,
  };

  const colunas: ColDef<LancamentoLinha>[] = [
    {
      field: "data",
      headerName: "Data",
      width: 170,
      initialSort: "asc",
      valueFormatter: (p) => (p.value ? formatarData(p.value) : ""),
      cellRenderer: (p: ICellRendererParams<LancamentoLinha>) =>
        p.data && (
          <div className="flex h-full items-center gap-2">
            <span>{p.valueFormatted}</span>
            {!varios && p.data.competencia !== p.data.data.slice(0, 7) && (
              <Badge
                variant="outline"
                className="gap-1 font-normal"
                title={`Competência: ${formatarCompetencia(p.data.competencia)} (diferente do mês da data)`}
              >
                <CalendarClock />
                {formatarCompetencia(p.data.competencia).replace(
                  /\/\d{2}(\d{2})$/,
                  "/$1",
                )}
              </Badge>
            )}
          </div>
        ),
    },
    ...(varios
      ? [
          {
            field: "competencia",
            headerName: "Competência",
            width: 130,
            valueFormatter: (p) =>
              p.value ? formatarCompetencia(p.value) : "",
            // Ordena pelo valor "YYYY-MM".
          } satisfies ColDef<LancamentoLinha>,
        ]
      : []),
    {
      field: "descricao",
      headerName: "Descrição",
      flex: 1,
      minWidth: 180,
      cellRenderer: (p: ICellRendererParams<LancamentoLinha>) =>
        p.data && (
          <div className="flex h-full items-center gap-2">
            <span
              className={cn("truncate", p.data.semEfeito && "line-through")}
            >
              {p.data.descricao}
            </span>
            {p.data.importado && (
              <CloudDownload
                aria-label={rotuloOrigem(p.data)}
                className="size-3.5 shrink-0 text-muted-foreground"
              >
                <title>{rotuloOrigem(p.data)}</title>
              </CloudDownload>
            )}
            {p.data.semEfeito && (
              <Badge
                variant="outline"
                className="border-dashed font-normal text-muted-foreground"
                title="Registrado, mas fora de todos os totais"
              >
                sem efeito
              </Badge>
            )}
            {p.data.recorrente && (
              <Badge
                variant="outline"
                className="gap-1 font-normal"
                title="Recorrente"
              >
                <Repeat className="size-3" />
                {p.data.parcela}/{p.data.totalParcelas}
              </Badge>
            )}
            {/* A conta ou o cartão, à direita (uma coluna a mais não cabe na tela). */}
            {p.data.origemId && (
              <span className="ml-auto max-w-40 shrink-0 truncate pl-2 text-xs text-muted-foreground">
                {nomeDaOrigem(p.data.origemId, origemPorId)}
              </span>
            )}
          </div>
        ),
    },
    { field: "categoriaNome", headerName: "Categoria", width: 140 },
    {
      field: "tags",
      headerName: "Tags",
      width: 130,
      sortable: false,
      cellDataType: false, // lista de textos: exibida pelo cellRenderer
      cellRendererParams: ignorarCliqueEmControles,
      cellRenderer: (p: ICellRendererParams<LancamentoLinha>) =>
        p.data && (
          <div className="flex h-full items-center gap-1 overflow-hidden">
            {p.data.tags.map((t) => (
              <button
                key={t}
                type="button"
                title={
                  tagsFiltro.includes(t)
                    ? `Tirar "${t}" do filtro`
                    : `Filtrar por "${t}"`
                }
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
      headerTooltip:
        "Tipo e forma de pagamento (cartão ou à vista); a conta ou o cartão aparece na descrição e ao passar o mouse no ícone",
      width: 120,
      valueFormatter: (p) => (p.value === "receita" ? "Receita" : "Despesa"),
      // Ao lado do tipo, o ícone da forma de pagamento (uma coluna a mais não cabe na tela).
      cellRenderer: (p: ICellRendererParams<LancamentoLinha>) => {
        if (!p.data) return null;
        const cartao = p.data.formaPagamento === "cartao";
        const Icone = cartao ? CreditCard : Banknote;
        const nome = nomeDaOrigem(p.data.origemId, origemPorId);
        const forma = [FORMAS_PAGAMENTO_ROTULO[p.data.formaPagamento], nome]
          .filter(Boolean)
          .join(" · ");
        return (
          <span className="inline-flex items-center gap-2">
            {p.valueFormatted}
            <span title={forma} className="inline-flex">
              <Icone
                className={cn(
                  "size-4",
                  cartao ? "text-foreground" : "text-muted-foreground",
                )}
                aria-label={forma}
              />
            </span>
          </span>
        );
      },
    },
    {
      field: "valor",
      headerName: "Valor",
      width: 180,
      type: "rightAligned",
      valueFormatter: (p) =>
        p.data
          ? `${p.data.tipo === "receita" ? "+" : "−"} ${formatarBRL(p.value ?? 0)}`
          : "",
      // cellClass próprio substitui a classe do type "rightAligned"; repete aqui.
      cellClass: (p) =>
        cn(
          "ag-right-aligned-cell tabular-nums",
          p.data?.semEfeito && "line-through",
        ),
    },
    {
      colId: "acoes",
      headerName: "Status",
      width: 136,
      pinned: "right",
      sortable: false,
      cellRendererParams: ignorarCliqueEmControles,
      cellRenderer: (p: ICellRendererParams<LancamentoLinha>) =>
        p.data && (
          <AcoesLancamento
            lancamento={p.data}
            className="h-full justify-between"
            onEditar={setEditando}
            onPago={marcarPago}
            onCaixa={(l) => adicionarAoCaixa([l.id])}
            onConciliar={setConciliando}
            onDesfazerConciliacao={desfazerConciliacao}
            caixaDesabilitado={adicionandoCaixa}
          />
        ),
    },
  ];

  return (
    <div
      className={cn(
        "flex flex-col gap-4",
        celular && (selecionados.length ? "pb-72" : "pb-20"),
      )}
    >
      <dl className="grid grid-cols-2 gap-2 md:grid-cols-4 md:gap-3">
        {[
          ["Receitas", totais.receitas],
          ["Despesas", totais.despesas],
          ["Saldo", totais.receitas - totais.despesas],
          ["Despesas a pagar", totais.pendente],
        ].map(([rotulo, valor]) => (
          <div key={rotulo} className="rounded-xl border p-3">
            <dt className="text-xs text-muted-foreground">{rotulo}</dt>
            <dd className="text-base font-semibold tabular-nums md:text-lg">
              {formatarBRL(valor as number)}
            </dd>
          </div>
        ))}
      </dl>

      <div className="flex flex-wrap items-center gap-2">
        <Input
          placeholder="Buscar…"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          className="h-8 w-64 max-md:min-w-0 max-md:flex-1"
        />
        <Button
          variant="outline"
          size="sm"
          onClick={() => setFiltrosAbertos(true)}
          className={cn(filtrosAtivos > 0 && "border-primary")}
        >
          <SlidersHorizontal />
          Filtros
          {filtrosAtivos > 0 && (
            <Badge className="h-4 min-w-4 px-1 text-[10px] tabular-nums">
              {filtrosAtivos}
            </Badge>
          )}
        </Button>
        <Sheet open={filtrosAbertos} onOpenChange={setFiltrosAbertos}>
          <SheetContent
            side="right"
            className="overflow-y-auto max-sm:data-[side=right]:w-full"
          >
            <SheetHeader>
              <SheetTitle>Filtros</SheetTitle>
              <SheetDescription>
                Valem na hora para a lista e os totais e continuam ao trocar de
                mês.
              </SheetDescription>
            </SheetHeader>
            <div className="flex flex-col gap-5 px-6">
              <SecaoFiltro titulo="Tipo">
                <Segmentos
                  rotulo="Tipo"
                  valor={tipo}
                  onChange={trocarTipo}
                  opcoes={[
                    ["todos", "Todos"],
                    ["receita", "Receitas"],
                    ["despesa", "Despesas"],
                  ]}
                />
              </SecaoFiltro>
              <SecaoFiltro titulo="Status">
                <Segmentos
                  rotulo="Status"
                  valor={status}
                  onChange={setStatus}
                  opcoes={[
                    ["todos", "Todos"],
                    ["pendente", "Pendentes"],
                    ["pago", "Pagos"],
                    ["sem_efeito", "Sem efeito"],
                  ]}
                />
              </SecaoFiltro>
              <SecaoFiltro titulo="Origem">
                <Segmentos
                  rotulo="Origem"
                  valor={origem}
                  onChange={setOrigem}
                  opcoes={[
                    ["todos", "Todos"],
                    ["importado", "Importados"],
                    ["manual", "Manuais"],
                  ]}
                />
              </SecaoFiltro>
              <SecaoFiltro titulo="Forma de pagamento">
                <Segmentos
                  rotulo="Forma de pagamento"
                  valor={pagamento}
                  onChange={setPagamento}
                  opcoes={[
                    ["todos", "Todos"],
                    ["a_vista", "À vista"],
                    ["cartao", "Cartão"],
                  ]}
                />
              </SecaoFiltro>
              {origens.length > 0 && (
                <SecaoFiltro titulo="Conta ou cartão">
                  <div className="flex flex-wrap gap-2">
                    {origens.length > 0 && (
                      <FiltroConta
                        valor={conta}
                        onChange={(v) => {
                          // Na lista de uma fatura, outro cartão abre a mesma fatura dele;
                          // outra conta volta aos meses.
                          if (!fatura) return setConta(v);
                          irParaFatura(
                            v,
                            origemPorId.get(v)?.tipo === "cartao" ? fatura : "",
                          );
                        }}
                        origens={origens}
                        origemPorId={origemPorId}
                      />
                    )}
                    {origemPorId.get(conta)?.tipo === "cartao" && (
                      <FiltroFatura
                        valor={fatura}
                        onChange={(v) => irParaFatura(conta, v)}
                        aberta={origemPorId.get(conta)?.faturaAberta}
                      />
                    )}
                  </div>
                </SecaoFiltro>
              )}
              <SecaoFiltro
                titulo="Categorias"
                acao={
                  categoriasFiltro.length > 0 && (
                    <button
                      type="button"
                      className="text-xs text-muted-foreground hover:text-foreground hover:underline"
                      onClick={() => setCategoriasFiltro([])}
                    >
                      Limpar
                    </button>
                  )
                }
              >
                <div className="flex max-h-72 flex-col gap-3 overflow-y-auto rounded-lg border p-2">
                  {(["receita", "despesa"] as const).map((t) => {
                    // As marcadas continuam visíveis mesmo fora do tipo escolhido.
                    const grupo = categorias.filter(
                      (c) =>
                        c.tipo === t &&
                        (opcoesCategoria.includes(c) ||
                          categoriasFiltro.includes(String(c.id))),
                    );
                    if (!grupo.length) return null;
                    return (
                      <div key={t} className="flex flex-col gap-0.5">
                        <p className="px-1 text-xs font-medium text-muted-foreground">
                          {t === "receita" ? "Receitas" : "Despesas"}
                        </p>
                        {grupo.map((c) => (
                          <label
                            key={c.id}
                            className="flex cursor-pointer items-center gap-2 rounded-md px-1 py-1 hover:bg-muted"
                          >
                            <Checkbox
                              checked={categoriasFiltro.includes(String(c.id))}
                              onCheckedChange={() =>
                                alternarCategoriaFiltro(String(c.id))
                              }
                            />
                            {c.nome}
                          </label>
                        ))}
                      </div>
                    );
                  })}
                </div>
              </SecaoFiltro>
              <SecaoFiltro
                titulo="Tags"
                acao={
                  tagsFiltro.length > 0 && (
                    <button
                      type="button"
                      className="text-xs text-muted-foreground hover:text-foreground hover:underline"
                      onClick={() => setTagsFiltro([])}
                    >
                      Limpar
                    </button>
                  )
                }
              >
                {tagsDoMes.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    Nenhum lançamento com tag{" "}
                    {varios ? "nestes meses" : "neste mês"}.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {tagsDoMes.map((t) => (
                      <button
                        key={t}
                        type="button"
                        aria-pressed={tagsFiltro.includes(t)}
                        onClick={() => alternarTagFiltro(t)}
                      >
                        <Badge
                          variant={
                            tagsFiltro.includes(t) ? "default" : "secondary"
                          }
                          className="cursor-pointer font-normal"
                        >
                          {t}
                        </Badge>
                      </button>
                    ))}
                  </div>
                )}
              </SecaoFiltro>
            </div>
            <SheetFooter className="flex-row">
              <Button
                variant="outline"
                className="flex-1"
                onClick={limparFiltros}
                disabled={!filtrosAtivos}
              >
                <X /> Limpar tudo
              </Button>
              <Button
                className="flex-1"
                onClick={() => setFiltrosAbertos(false)}
              >
                Ver {linhas.length}{" "}
                {linhas.length === 1 ? "lançamento" : "lançamentos"}
              </Button>
            </SheetFooter>
          </SheetContent>
        </Sheet>
        <Select
          items={AGRUPAMENTOS_ROTULO}
          value={agrupar}
          onValueChange={(v) => v && setAgrupar(v as Agrupamento)}
        >
          <SelectTrigger size="sm" aria-label="Agrupar" className="gap-1.5">
            <Group className="size-4 text-muted-foreground" />
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(Object.keys(AGRUPAMENTOS_ROTULO) as Agrupamento[]).map((a) => (
              <SelectItem key={a} value={a}>
                {AGRUPAMENTOS_ROTULO[a]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {grupos && grupos.length > 0 && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() =>
              setRecolhidos(
                todosRecolhidos
                  ? new Set()
                  : new Set(grupos.map((g) => g.chave)),
              )
            }
          >
            {todosRecolhidos ? <ChevronsUpDown /> : <ChevronsDownUp />}
            {todosRecolhidos ? "Expandir todos" : "Recolher todos"}
          </Button>
        )}
        {/* No celular vira um botão flutuante (some enquanto há seleção, para dar lugar à barra). */}
        <Button
          className={cn(
            "ml-auto max-md:fixed max-md:right-4 max-md:bottom-[calc(1rem+env(safe-area-inset-bottom))] max-md:z-30 max-md:h-12 max-md:px-5 max-md:shadow-lg",
            celular && selecionados.length > 0 && "hidden",
          )}
          onClick={() => setEditando({})}
        >
          <Plus /> Novo lançamento
        </Button>
      </div>

      {selecionados.length > 0 && (
        <div className="flex flex-col gap-2 rounded-lg border border-primary/40 bg-primary/5 px-3 py-2 text-sm max-md:fixed max-md:rounded-2xl max-md:inset-x-3 max-md:bottom-[calc(0.75rem+env(safe-area-inset-bottom))] max-md:z-30 max-md:max-h-[60svh] max-md:overflow-y-auto max-md:bg-background max-md:shadow-xl">
          <div className="flex flex-wrap items-center gap-2 max-md:pr-8">
            <span className="font-medium">
              {selecionados.length}{" "}
              {selecionados.length === 1 ? "selecionado" : "selecionados"}
            </span>
            <span className="text-muted-foreground tabular-nums">
              ({totalSelecionado < 0 ? "−" : "+"}{" "}
              {formatarBRL(Math.abs(totalSelecionado))})
            </span>
            {nSemEfeito < selecionados.length && (
              <Button
                size="sm"
                variant="outline"
                className="ml-auto bg-background max-md:ml-0 max-md:flex-1"
                onClick={() => marcarSemEfeito(true)}
                disabled={marcandoSemEfeito}
                title="Mantém o lançamento e o valor, mas tira de todos os totais"
              >
                {marcandoSemEfeito ? (
                  <Loader2 className="animate-spin" />
                ) : (
                  <CircleSlash />
                )}
                <span className="md:hidden">Sem efeito</span>
                <span className="max-md:hidden">Marcar sem efeito</span>
              </Button>
            )}
            {nSemEfeito > 0 && (
              <Button
                size="sm"
                variant="outline"
                className={cn(
                  "bg-background max-md:flex-1",
                  nSemEfeito === selecionados.length && "ml-auto max-md:ml-0",
                )}
                onClick={() => marcarSemEfeito(false)}
                disabled={marcandoSemEfeito}
              >
                {marcandoSemEfeito ? (
                  <Loader2 className="animate-spin" />
                ) : (
                  <RotateCcw />
                )}
                Voltar a contar
              </Button>
            )}
            {selecionados.length >= 2 && (
              <Button
                size="sm"
                variant="outline"
                className="bg-background max-md:flex-1"
                onClick={() => setUnificarAberto(true)}
                disabled={selecionados.length > 50}
                title={
                  selecionados.length > 50
                    ? "Selecione no máximo 50 lançamentos para unificar"
                    : "Junta lançamentos duplicados em um só"
                }
              >
                <Merge />
                Unificar
              </Button>
            )}
            <Button
              size="sm"
              variant="outline"
              className="bg-background max-md:flex-1"
              onClick={() => adicionarAoCaixa(idsSelecionados, limparSelecao)}
              disabled={adicionandoCaixa}
              title="Lança os selecionados no fluxo de caixa, na data de cada um"
            >
              {adicionandoCaixa ? (
                <Loader2 className="animate-spin" />
              ) : (
                <Landmark />
              )}
              <span className="md:hidden">Caixa</span>
              <span className="max-md:hidden">Adicionar ao caixa</span>
            </Button>
            <Button
              size="sm"
              variant="destructive"
              className="max-md:flex-1"
              onClick={excluirSelecionados}
              disabled={excluindo}
            >
              {excluindo ? <Loader2 className="animate-spin" /> : <Trash2 />}
              Excluir
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={limparSelecao}
              aria-label="Limpar seleção"
              className="max-md:absolute max-md:top-1.5 max-md:right-1.5"
            >
              <X /> <span className="max-md:hidden">Limpar seleção</span>
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <div className="flex flex-wrap items-center gap-2 max-md:w-full max-md:flex-nowrap">
              <span className="text-muted-foreground max-md:sr-only">
                Categoria:
              </span>
              {tipoLote ? (
                <>
                  <Select
                    items={itensLote}
                    value={categoriaLote || null}
                    onValueChange={(v) => setCategoriaLote(String(v ?? ""))}
                  >
                    <SelectTrigger
                      size="sm"
                      className="w-52 bg-background max-md:w-auto max-md:min-w-0 max-md:flex-1"
                      aria-label="Nova categoria"
                    >
                      <SelectValue
                        placeholder={
                          tipoLote === "receita"
                            ? "Categoria de receita…"
                            : "Categoria de despesa…"
                        }
                      />
                    </SelectTrigger>
                    <SelectContent>
                      {opcoesLote.map((c) => (
                        <SelectItem key={c.id} value={String(c.id)}>
                          {c.nome}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button
                    size="sm"
                    onClick={aplicarCategoria}
                    disabled={!categoriaLote || aplicando}
                  >
                    {aplicando && <Loader2 className="animate-spin" />}
                    <span className="md:hidden">Alterar</span>
                    <span className="max-md:hidden">Alterar categoria</span>
                  </Button>
                </>
              ) : (
                <span className="text-muted-foreground">
                  há receitas e despesas na seleção; selecione só um tipo para
                  trocar.
                </span>
              )}
            </div>
            {origens.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 max-md:w-full max-md:flex-nowrap">
                <span className="text-muted-foreground max-md:sr-only">
                  Conta/cartão:
                </span>
                <Select
                  items={{
                    nenhuma: "Sem conta/cartão",
                    ...Object.fromEntries(origens.map((o) => [o.id, o.nome])),
                  }}
                  value={origemLote || null}
                  onValueChange={(v) => setOrigemLote(String(v ?? ""))}
                >
                  <SelectTrigger
                    size="sm"
                    className="w-52 bg-background max-md:w-auto max-md:min-w-0 max-md:flex-1"
                    aria-label="Nova conta ou cartão"
                  >
                    <SelectValue placeholder="Conta ou cartão…" />
                  </SelectTrigger>
                  <SelectContent>
                    {(["conta", "cartao"] as const).map((t) => {
                      const grupo = origens.filter((o) => o.tipo === t);
                      if (!grupo.length) return null;
                      return (
                        <SelectGroup key={t}>
                          <SelectLabel>
                            {t === "conta" ? "Contas" : "Cartões"}
                          </SelectLabel>
                          {grupo.map((o) => (
                            <SelectItem key={o.id} value={o.id}>
                              {o.nome}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      );
                    })}
                    <SelectSeparator />
                    <SelectItem value="nenhuma">Sem conta/cartão</SelectItem>
                  </SelectContent>
                </Select>
                <Button
                  size="sm"
                  onClick={aplicarOrigem}
                  disabled={!origemLote || aplicandoOrigem}
                  title="A forma de pagamento acompanha: cartão de crédito → cartão; conta → à vista"
                >
                  {aplicandoOrigem && <Loader2 className="animate-spin" />}
                  <span className="md:hidden">Alterar</span>
                  <span className="max-md:hidden">Alterar conta/cartão</span>
                </Button>
              </div>
            )}
            <form
              className="flex flex-wrap items-center gap-2 max-md:w-full"
              onSubmit={(e) => {
                e.preventDefault();
                alterarTags({ adicionar: [tagLote] });
              }}
            >
              <span className="text-muted-foreground max-md:sr-only">
                Tags:
              </span>
              <Input
                list="tags-lote"
                value={tagLote}
                onChange={(e) => setTagLote(e.target.value)}
                placeholder="Nova tag…"
                maxLength={TAG_MAX_CARACTERES}
                aria-label="Tag para adicionar"
                className="h-7 w-40 bg-background max-md:w-auto max-md:min-w-0 max-md:flex-1"
              />
              <datalist id="tags-lote">
                {tagsExistentes.map((t) => (
                  <option key={t} value={t} />
                ))}
              </datalist>
              <Button
                size="sm"
                type="submit"
                disabled={!tagLote.trim() || alterandoTags}
                aria-label="Adicionar tag"
              >
                {alterandoTags ? (
                  <Loader2 className="animate-spin" />
                ) : (
                  <Plus />
                )}
                <span className="md:hidden">Tag</span>
                <span className="max-md:hidden">Adicionar tag</span>
              </Button>
              {tagsDaSelecao.map(([t, n]) => (
                <Badge
                  key={t}
                  variant="secondary"
                  className="gap-0.5 pr-0.5 font-normal"
                >
                  {t}
                  {n < selecionados.length && (
                    <span className="text-muted-foreground">({n})</span>
                  )}
                  <button
                    type="button"
                    disabled={alterandoTags}
                    onClick={() => alterarTags({ remover: [t] })}
                    className="rounded-full p-0.5 hover:bg-foreground/10"
                    title={`Remover "${t}" dos selecionados`}
                    aria-label={`Remover tag ${t} dos selecionados`}
                  >
                    <X />
                  </button>
                </Badge>
              ))}
            </form>
          </div>
        </div>
      )}

      {celular ? (
        <ListaCards
          linhas={linhas}
          selecionados={new Set(idsSelecionados)}
          onSelecionar={(l, marcado) =>
            setSelecionadosIds((atual) =>
              marcado ? [...atual, l.id] : atual.filter((id) => id !== l.id),
            )
          }
          onEditar={setEditando}
          onPago={marcarPago}
          onCaixa={(l) => adicionarAoCaixa([l.id])}
          onConciliar={setConciliando}
          onDesfazerConciliacao={desfazerConciliacao}
          caixaDesabilitado={adicionandoCaixa}
          tagsFiltro={tagsFiltro}
          onTag={alternarTagFiltro}
          mostrarCompetencia={varios}
          origemPorId={origemPorId}
          grupos={grupos}
          recolhidos={recolhidos}
          onAlternarGrupo={alternarGrupo}
          vazio={busca.trim() ? "Nada encontrado na busca." : vazioPeriodo}
        />
      ) : (
        <DataGrid<LancamentoLinha>
          ref={grid}
          className="h-[calc(100svh-17rem)] min-h-80"
          rowData={linhasGrade}
          rowSelection={{
            mode: "multiRow",
            enableClickSelection: false,
            selectAll: "filtered",
            isRowSelectable: (n) => !ehGrupo(n.data),
          }}
          isFullWidthRow={(p) => ehGrupo(p.rowNode.data)}
          fullWidthCellRenderer={(p: ICellRendererParams) =>
            ehGrupo(p.data) && (
              <CabecalhoGrupo
                grupo={p.data.grupo}
                recolhido={recolhidos.has(p.data.grupo.chave)}
                onAlternar={alternarGrupo}
              />
            )
          }
          // Agrupado: a ordenação das colunas vale dentro de cada grupo.
          postSortRows={(p) => {
            if (!grupos || agrupar === "nenhum") return;
            const cabecalhos = new Map<string, (typeof p.nodes)[number]>();
            const itens = new Map<string, typeof p.nodes>();
            for (const n of p.nodes) {
              if (ehGrupo(n.data)) cabecalhos.set(n.data.grupo.chave, n);
              else if (n.data) {
                const k = chaveGrupo(n.data, agrupar);
                itens.set(k, [...(itens.get(k) ?? []), n]);
              }
            }
            p.nodes.length = 0;
            for (const g of grupos) {
              const c = cabecalhos.get(g.chave);
              if (c) p.nodes.push(c);
              p.nodes.push(...(itens.get(g.chave) ?? []));
            }
          }}
          onSelectionChanged={(e) =>
            setSelecionadosIds(e.api.getSelectedRows().map((l) => l.id))
          }
          columnDefs={colunas}
          getRowId={(p) => String(p.data.id)}
          onRowDoubleClicked={(e) => !ehGrupo(e.data) && setEditando(e.data)}
          getRowStyle={(p) =>
            p.data?.semEfeito ? { opacity: 0.6 } : undefined
          }
          overlayNoRowsTemplate={
            busca.trim() ? "Nada encontrado na busca." : vazioPeriodo
          }
        />
      )}

      <UnificarDialog
        lancamentos={selecionados}
        aberto={unificarAberto && selecionados.length >= 2}
        onAbertoChange={setUnificarAberto}
        onUnificado={limparSelecao}
      />
      <LancamentoSheet
        lancamento={editando}
        categorias={categorias}
        tagsExistentes={tagsExistentes}
        origens={origens}
        dataPadrao={dataPadrao}
        onClose={() => setEditando(undefined)}
      />
      <ConciliarDialog
        lancamento={conciliando}
        onClose={() => setConciliando(null)}
      />
    </div>
  );
}
