"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  CalendarClock,
  ChevronDown,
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
  ReceiptText,
  Repeat,
  RotateCcw,
  SearchX,
  SlidersHorizontal,
  Tag,
  Tags,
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
import { PARAM_CONCILIAR } from "@/components/importacao/conciliar-despezzas";
import { Indicador, seloDaMeta } from "@/components/dashboard/indicador";
import { Badge } from "@/components/ui/badge";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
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
import { COR_TEXTO_RECEITA } from "@/lib/cores";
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

const MESES_CURTOS = [
  "jan", "fev", "mar", "abr", "mai", "jun",
  "jul", "ago", "set", "out", "nov", "dez",
];

/** "12 dez" (com o ano, "12 dez 25", quando não é o ano de hoje). */
function dataCurta(iso: string, hoje: string) {
  const [a, m, d] = iso.split("-");
  const base = `${Number(d)} ${MESES_CURTOS[Number(m) - 1]}`;
  return a === hoje.slice(0, 4) ? base : `${base} ${a.slice(2)}`;
}

/** Ícone da forma de pagamento e o nome da conta ou do cartão, à direita da descrição. */
function OrigemDaLinha({
  lancamento: l,
  origemPorId,
}: {
  lancamento: LancamentoLinha;
  origemPorId: Map<string, OrigemLancamento>;
}) {
  const cartao = l.formaPagamento === "cartao";
  const Icone = cartao ? CreditCard : Banknote;
  const nome = nomeDaOrigem(l.origemId, origemPorId);
  const forma = [FORMAS_PAGAMENTO_ROTULO[l.formaPagamento], nome]
    .filter(Boolean)
    .join(" · ");
  return (
    <span
      className="ml-auto flex max-w-44 shrink-0 items-center gap-1.5 pl-2 text-xs text-muted-foreground"
      title={forma}
    >
      <Icone className="size-3.5 shrink-0" aria-label={forma} />
      {nome && <span className="truncate">{nome}</span>}
    </span>
  );
}

/** Lista vazia: explica por quê e oferece o próximo passo. */
function EstadoVazio({
  texto,
  filtrado,
  onLimpar,
  onNovo,
  onImportar,
}: {
  texto: string;
  filtrado: boolean;
  onLimpar: () => void;
  onNovo: () => void;
  onImportar: () => void;
}) {
  return (
    <div className="flex min-h-64 flex-1 flex-col items-center justify-center gap-3 rounded-xl border border-dashed p-8 text-center">
      <span className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
        {filtrado ? (
          <SearchX className="size-6" />
        ) : (
          <ReceiptText className="size-6" />
        )}
      </span>
      <div className="flex flex-col gap-1">
        <p className="font-medium">
          {filtrado ? "Nada encontrado com esses filtros" : texto}
        </p>
        <p className="max-w-sm text-sm text-muted-foreground">
          {filtrado
            ? "Tire algum filtro ou a busca para ver mais lançamentos."
            : "Registre à mão ou traga as transações das suas contas e cartões no Despezzas."}
        </p>
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        {filtrado ? (
          <Button variant="outline" size="sm" onClick={onLimpar}>
            <X /> Limpar filtros
          </Button>
        ) : (
          <>
            <Button size="sm" onClick={onNovo}>
              <Plus /> Novo lançamento
            </Button>
            <Button variant="outline" size="sm" onClick={onImportar}>
              <CloudDownload /> Importar do Despezzas
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

/** Botão da barra de seleção que abre uma edição em lote num popover. */
function EdicaoLote({
  aberto,
  onAbertoChange,
  icone,
  rotulo,
  titulo,
  children,
}: {
  aberto: boolean;
  onAbertoChange: (v: boolean) => void;
  icone: React.ReactNode;
  rotulo: string;
  titulo: string;
  children: React.ReactNode;
}) {
  return (
    <Popover open={aberto} onOpenChange={onAbertoChange}>
      <PopoverTrigger
        render={<Button size="sm" variant="outline" className="bg-background" />}
      >
        {icone}
        {rotulo}
        <ChevronDown className="opacity-60" />
      </PopoverTrigger>
      <PopoverContent side="top" align="start" className="w-80 gap-3 rounded-2xl">
        <p className="text-xs font-medium text-muted-foreground">{titulo}</p>
        {children}
      </PopoverContent>
    </Popover>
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
  hoje,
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
  /** Dia de hoje (YYYY-MM-DD), para o que está atrasado. */
  hoje: string;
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
  /** Filtros do painel e a busca. */
  function limparTudo() {
    limparFiltros();
    setBusca("");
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
  // Qual das edições em lote (popover) está aberta.
  const [loteAberto, setLoteAberto] = useState<
    "categoria" | "conta" | "tags" | null
  >(null);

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
    const t = {
      receitas: 0,
      despesas: 0,
      pendente: 0,
      nPendentes: 0,
      atrasado: 0,
      nAtrasados: 0,
    };
    for (const l of daCategoria) {
      if (l.semEfeito) continue; // fica na lista, fora dos totais
      if (l.tipo === "receita") t.receitas += l.valor;
      else {
        t.despesas += l.valor;
        if (!l.pago) {
          t.pendente += l.valor;
          t.nPendentes++;
          if (l.data < hoje) {
            t.atrasado += l.valor;
            t.nAtrasados++;
          }
        }
      }
    }
    return t;
  }, [daCategoria, hoje]);

  // Totais do que está na lista agora (com tipo e status), para o rodapé.
  const totaisLista = useMemo(() => {
    const t = { receitas: 0, despesas: 0, semEfeito: 0 };
    for (const l of linhas) {
      if (l.semEfeito) t.semEfeito++;
      else if (l.tipo === "receita") t.receitas += l.valor;
      else t.despesas += l.valor;
    }
    return t;
  }, [linhas]);

  // Planejado das categorias nos meses da tela (as metas), por tipo.
  const planejado = useMemo(() => {
    const tipoDe = new Map(categorias.map((c) => [c.id, c.tipo]));
    const p = { receitas: 0, despesas: 0 };
    for (const [id, m] of Object.entries(metas)) {
      const t = tipoDe.get(Number(id));
      if (t === "receita") p.receitas += m.meta;
      else if (t === "despesa") p.despesas += m.meta;
    }
    return p;
  }, [categorias, metas]);

  /** Filtro aplicado, com o texto do chip e como tirá-lo. `total`: muda os totais. */
  type FiltroAtivo = {
    chave: string;
    rotulo: string;
    total: boolean;
    limpar: () => void;
  };
  const ROTULOS_STATUS: Record<FiltroStatus, string> = {
    todos: "",
    pendente: "Pendentes",
    pago: "Pagos",
    sem_efeito: "Sem efeito",
  };
  const ativos: FiltroAtivo[] = [];
  if (tipo !== "todos")
    ativos.push({
      chave: "tipo",
      rotulo: tipo === "receita" ? "Receitas" : "Despesas",
      total: false,
      limpar: () => setTipo("todos"),
    });
  if (status !== "todos")
    ativos.push({
      chave: "status",
      rotulo: ROTULOS_STATUS[status],
      total: false,
      limpar: () => setStatus("todos"),
    });
  if (origem !== "todos")
    ativos.push({
      chave: "origem",
      rotulo: origem === "importado" ? "Importados" : "Manuais",
      total: true,
      limpar: () => setOrigem("todos"),
    });
  if (pagamento !== "todos")
    ativos.push({
      chave: "pagamento",
      rotulo: FORMAS_PAGAMENTO_ROTULO[pagamento],
      total: true,
      limpar: () => setPagamento("todos"),
    });
  if (conta)
    ativos.push({
      chave: "conta",
      rotulo:
        conta === "sem"
          ? "Sem conta/cartão"
          : (nomeDaOrigem(conta, origemPorId) ?? "Conta removida"),
      total: true,
      limpar: () => (fatura ? irParaFatura("", "") : setConta("")),
    });
  if (fatura)
    ativos.push({
      chave: "fatura",
      rotulo: `Fatura ${formatarCompetencia(fatura)}`,
      total: true,
      limpar: () => irParaFatura(conta, ""),
    });
  if (categoriasFiltro.length)
    ativos.push({
      chave: "categorias",
      rotulo:
        categoriasFiltro.length === 1
          ? (categorias.find((c) => String(c.id) === categoriasFiltro[0])
              ?.nome ?? "1 categoria")
          : `${categoriasFiltro.length} categorias`,
      total: true,
      limpar: () => setCategoriasFiltro([]),
    });
  for (const t of tagsFiltro)
    ativos.push({
      chave: `tag:${t}`,
      rotulo: `#${t}`,
      total: true,
      limpar: () => alternarTagFiltro(t),
    });
  if (busca.trim())
    ativos.push({
      chave: "busca",
      rotulo: `“${busca.trim()}”`,
      total: true,
      limpar: () => setBusca(""),
    });
  const filtrosNosTotais = ativos.filter((f) => f.total);
  // Comparar com o planejado só faz sentido com todos os lançamentos do período.
  const comparaPlano = !filtrosNosTotais.length && !fatura;
  const saldo = totais.receitas - totais.despesas;
  const saldoPlanejado = planejado.receitas - planejado.despesas;
  const diferencaSaldo = saldo - saldoPlanejado;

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
      setLoteAberto(null);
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
      setLoteAberto(null);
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
      width: 124,
      initialSort: "asc",
      valueFormatter: (p) => (p.value ? dataCurta(p.value, hoje) : ""),
      tooltipValueGetter: (p) => (p.value ? formatarData(p.value) : ""),
      cellRenderer: (p: ICellRendererParams<LancamentoLinha>) =>
        p.data && (
          <div className="flex h-full items-center gap-1.5 tabular-nums">
            <span>{p.valueFormatted}</span>
            {!varios && p.data.competencia !== p.data.data.slice(0, 7) && (
              <span
                className="inline-flex text-amber-600 dark:text-amber-400"
                title={`Competência: ${formatarCompetencia(p.data.competencia)} (diferente do mês da data)`}
              >
                <CalendarClock
                  className="size-3.5"
                  aria-label={`Competência ${formatarCompetencia(p.data.competencia)}`}
                />
              </span>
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
            {/* A forma de pagamento e a conta ou o cartão, à direita. */}
            <OrigemDaLinha lancamento={p.data} origemPorId={origemPorId} />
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
      field: "valor",
      headerName: "Valor",
      width: 150,
      type: "rightAligned",
      // Receita e despesa: o sinal e a cor do valor dizem o tipo.
      comparator: (a, b, na, nb) =>
        (na.data?.tipo === "receita" ? a : -a) -
        (nb.data?.tipo === "receita" ? b : -b),
      valueFormatter: (p) =>
        p.data
          ? `${p.data.tipo === "receita" ? "+" : "−"} ${formatarBRL(p.value ?? 0)}`
          : "",
      // cellClass próprio substitui a classe do type "rightAligned"; repete aqui.
      cellClass: (p) =>
        cn(
          "ag-right-aligned-cell font-medium tabular-nums",
          p.data?.tipo === "receita" && COR_TEXTO_RECEITA,
          p.data?.semEfeito && "line-through",
        ),
    },
    {
      colId: "acoes",
      headerName: "Status",
      width: 164,
      pinned: "right",
      sortable: false,
      cellRendererParams: ignorarCliqueEmControles,
      cellRenderer: (p: ICellRendererParams<LancamentoLinha>) =>
        p.data && (
          <AcoesLancamento
            lancamento={p.data}
            className="h-full"
            acoesNoHover
            hoje={hoje}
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
        "relative flex flex-col gap-4",
        celular && (selecionados.length ? "pb-36" : "pb-20"),
      )}
    >
      <section className="flex flex-col gap-2">
        <div
          className={cn(
            "grid grid-cols-2 gap-2 md:gap-3",
            totais.pendente > 0 ? "lg:grid-cols-4" : "lg:grid-cols-3",
          )}
        >
          <Indicador
            cor="receita"
            titulo="Receitas"
            valor={formatarBRL(totais.receitas)}
            selo={
              comparaPlano
                ? seloDaMeta("receita", totais.receitas, planejado.receitas)
                : null
            }
            detalhe={
              comparaPlano && planejado.receitas > 0
                ? `Planejado ${formatarBRL(planejado.receitas)}`
                : undefined
            }
          />
          <Indicador
            cor="despesa"
            titulo="Despesas"
            valor={formatarBRL(totais.despesas)}
            selo={
              comparaPlano
                ? seloDaMeta("despesa", totais.despesas, planejado.despesas)
                : null
            }
            detalhe={
              comparaPlano && planejado.despesas > 0
                ? `Planejado ${formatarBRL(planejado.despesas)}`
                : undefined
            }
          />
          <Indicador
            titulo="Saldo"
            valor={formatarBRL(saldo)}
            tom={saldo < 0 ? "negativo" : "normal"}
            selo={
              comparaPlano && saldoPlanejado
                ? {
                    texto: `${diferencaSaldo >= 0 ? "+" : "−"}${formatarBRL(Math.abs(diferencaSaldo))} vs plano`,
                    tom: diferencaSaldo >= 0 ? "bom" : "ruim",
                  }
                : null
            }
            detalhe={
              comparaPlano && saldoPlanejado
                ? `Planejado ${formatarBRL(saldoPlanejado)}`
                : "Receitas menos despesas"
            }
          />
          {totais.pendente > 0 && (
            <Indicador
              titulo="A pagar"
              valor={formatarBRL(totais.pendente)}
              tom="atencao"
              selo={
                totais.nAtrasados
                  ? {
                      texto: `${totais.nAtrasados} ${totais.nAtrasados === 1 ? "atrasada" : "atrasadas"}`,
                      tom: "ruim",
                    }
                  : null
              }
              detalhe={
                `${totais.nPendentes} ${totais.nPendentes === 1 ? "despesa pendente" : "despesas pendentes"}` +
                (totais.atrasado
                  ? ` · ${formatarBRL(totais.atrasado)} em atraso`
                  : "")
              }
            />
          )}
        </div>
        {filtrosNosTotais.length > 0 && (
          <p className="text-xs text-muted-foreground">
            <SlidersHorizontal className="mr-1 inline size-3 align-[-1px]" />
            Totais só com:{" "}
            <span className="text-foreground">
              {filtrosNosTotais.map((f) => f.rotulo).join(" · ")}
            </span>
            {" "}— sem comparação com o planejado.
          </p>
        )}
      </section>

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
        {ativos.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 max-md:order-last max-md:w-full">
            {ativos.map((f) => (
              <Badge
                key={f.chave}
                variant="secondary"
                className="h-7 gap-1 pr-1 pl-2.5 font-normal"
              >
                <span className="max-w-40 truncate">{f.rotulo}</span>
                <button
                  type="button"
                  onClick={f.limpar}
                  className="rounded-full p-0.5 hover:bg-foreground/10"
                  aria-label={`Tirar o filtro ${f.rotulo}`}
                  title="Tirar este filtro"
                >
                  <X className="size-3" />
                </button>
              </Badge>
            ))}
            {ativos.length > 1 && (
              <button
                type="button"
                onClick={limparTudo}
                className="px-1 text-xs text-muted-foreground hover:text-foreground hover:underline"
              >
                Limpar tudo
              </button>
            )}
          </div>
        )}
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

      {/* Barra flutuante da seleção: tudo numa linha; as edições abrem em popovers. */}
      {selecionados.length > 0 && (
        <div
          role="toolbar"
          aria-label="Ações nos selecionados"
          className="fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-30 mx-auto flex w-fit max-w-[calc(100%-1.5rem)] flex-wrap items-center gap-2 rounded-2xl border bg-background/95 py-2 pr-2 pl-3 text-sm shadow-xl backdrop-blur md:absolute md:inset-x-auto md:bottom-16 md:left-1/2 md:w-max md:max-w-[calc(100%-2rem)] md:-translate-x-1/2"
        >
          <span className="font-medium whitespace-nowrap">
            {selecionados.length}{" "}
            {selecionados.length === 1 ? "selecionado" : "selecionados"}
            <span className="ml-1.5 font-normal text-muted-foreground tabular-nums">
              {totalSelecionado < 0 ? "−" : "+"}{" "}
              {formatarBRL(Math.abs(totalSelecionado))}
            </span>
          </span>
          <span aria-hidden className="h-5 w-px bg-border max-md:hidden" />
          <EdicaoLote
            aberto={loteAberto === "categoria"}
            onAbertoChange={(v) => setLoteAberto(v ? "categoria" : null)}
            icone={<Tag />}
            rotulo="Categoria"
            titulo="Mover os selecionados para a categoria"
          >
            {tipoLote ? (
              <div className="flex gap-2">
                <Select
                  items={itensLote}
                  value={categoriaLote || null}
                  onValueChange={(v) => setCategoriaLote(String(v ?? ""))}
                >
                  <SelectTrigger
                    size="sm"
                    className="min-w-0 flex-1"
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
                  Aplicar
                </Button>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                Há receitas e despesas na seleção; selecione só um tipo para
                trocar a categoria.
              </p>
            )}
          </EdicaoLote>
          {origens.length > 0 && (
            <EdicaoLote
              aberto={loteAberto === "conta"}
              onAbertoChange={(v) => setLoteAberto(v ? "conta" : null)}
              icone={<Landmark />}
              rotulo="Conta"
              titulo="Ligar os selecionados à conta ou ao cartão"
            >
              <div className="flex gap-2">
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
                    className="min-w-0 flex-1"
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
                >
                  {aplicandoOrigem && <Loader2 className="animate-spin" />}
                  Aplicar
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                A forma de pagamento acompanha: cartão de crédito → cartão;
                conta → à vista.
              </p>
            </EdicaoLote>
          )}
          <EdicaoLote
            aberto={loteAberto === "tags"}
            onAbertoChange={(v) => setLoteAberto(v ? "tags" : null)}
            icone={<Tags />}
            rotulo="Tags"
            titulo="Tags dos selecionados"
          >
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                alterarTags({ adicionar: [tagLote] });
              }}
            >
              <Input
                list="tags-lote"
                value={tagLote}
                onChange={(e) => setTagLote(e.target.value)}
                placeholder="Nova tag…"
                maxLength={TAG_MAX_CARACTERES}
                aria-label="Tag para adicionar"
                className="h-8 min-w-0 flex-1"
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
              >
                {alterandoTags ? (
                  <Loader2 className="animate-spin" />
                ) : (
                  <Plus />
                )}
                Adicionar
              </Button>
            </form>
            {tagsDaSelecao.length > 0 && (
              <div className="flex flex-wrap gap-1">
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
              </div>
            )}
          </EdicaoLote>
          <span aria-hidden className="h-5 w-px bg-border max-md:hidden" />
          {nSemEfeito < selecionados.length && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => marcarSemEfeito(true)}
              disabled={marcandoSemEfeito}
              title="Mantém o lançamento e o valor, mas tira de todos os totais"
            >
              {marcandoSemEfeito ? (
                <Loader2 className="animate-spin" />
              ) : (
                <CircleSlash />
              )}
              Sem efeito
            </Button>
          )}
          {nSemEfeito > 0 && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => marcarSemEfeito(false)}
              disabled={marcandoSemEfeito}
              title="Volta a contar nos totais"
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
              variant="ghost"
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
            variant="ghost"
            onClick={() => adicionarAoCaixa(idsSelecionados, limparSelecao)}
            disabled={adicionandoCaixa}
            title="Lança os selecionados no fluxo de caixa, na data de cada um"
          >
            {adicionandoCaixa ? (
              <Loader2 className="animate-spin" />
            ) : (
              <Landmark />
            )}
            Caixa
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="text-destructive hover:bg-destructive/10 hover:text-destructive"
            onClick={excluirSelecionados}
            disabled={excluindo}
          >
            {excluindo ? <Loader2 className="animate-spin" /> : <Trash2 />}
            Excluir
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            onClick={limparSelecao}
            aria-label="Limpar seleção"
            title="Limpar seleção"
          >
            <X />
          </Button>
        </div>
      )}

      {linhas.length === 0 ? (
        <EstadoVazio
          texto={vazioPeriodo}
          filtrado={ativos.length > 0}
          onLimpar={limparTudo}
          onNovo={() => setEditando({})}
          onImportar={() => {
            const params = new URLSearchParams(window.location.search);
            params.set(PARAM_CONCILIAR, "1");
            router.push(`?${params.toString().replaceAll("%2C", ",")}`, {
              scroll: false,
            });
          }}
        />
      ) : celular ? (
        <ListaCards
          hoje={hoje}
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
          zebra
          tooltipShowDelay={400}
          className="h-[calc(100svh-22rem)] min-h-80"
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
      {!celular && linhas.length > 0 && (
        <div className="-mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 rounded-lg border bg-muted/40 px-3 py-2 text-xs tabular-nums">
          <span className="text-muted-foreground">
            {linhas.length} {linhas.length === 1 ? "lançamento" : "lançamentos"}
            {ativos.length > 0 && " (com filtros)"}
            {totaisLista.semEfeito > 0 &&
              ` · ${totaisLista.semEfeito} sem efeito, fora da soma`}
          </span>
          {/* Com o filtro de tipo, só o total do tipo escolhido. */}
          {tipo !== "despesa" && (
            <span className="ml-auto text-muted-foreground">
              Receitas{" "}
              <strong className={cn("font-semibold", COR_TEXTO_RECEITA)}>
                + {formatarBRL(totaisLista.receitas)}
              </strong>
            </span>
          )}
          {tipo !== "receita" && (
            <span
              className={cn(
                "text-muted-foreground",
                tipo === "despesa" && "ml-auto",
              )}
            >
              Despesas{" "}
              <strong className="font-semibold text-foreground">
                − {formatarBRL(totaisLista.despesas)}
              </strong>
            </span>
          )}
          {tipo === "todos" && (
            <span className="text-muted-foreground">
              Saldo{" "}
              <strong
                className={cn(
                  "font-semibold text-foreground",
                  totaisLista.receitas < totaisLista.despesas &&
                    "text-destructive",
                )}
              >
                {formatarBRL(totaisLista.receitas - totaisLista.despesas)}
              </strong>
            </span>
          )}
        </div>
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
