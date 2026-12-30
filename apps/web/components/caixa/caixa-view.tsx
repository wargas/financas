"use client";

import {
  Fragment,
  useMemo,
  useState,
  useSyncExternalStore,
  useTransition,
} from "react";
import {
  ArrowLeftRight,
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
  Circle,
  CircleCheck,
  CloudDownload,
  CreditCard,
  EllipsisVertical,
  Link2,
  Landmark,
  Pencil,
  Plus,
  Search,
  Trash2,
  TriangleAlert,
  Unlink,
  X,
} from "lucide-react";
import { desfazerConciliacaoMovimento } from "@/lib/importacao/actions";
import { toast } from "sonner";
import { ConciliarMovimentoDialog } from "./conciliar-movimento-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  alterarMovimentosEmLote,
  excluirMovimento,
  excluirMovimentos,
} from "@/lib/caixa/actions";
import {
  LIMITE_ALERTA_CAIXA,
  type CaixaDoPeriodo,
  type ContaCaixa,
  type MovimentoCaixa,
  type VinculoMovimento,
} from "@financas/core/caixa/tipos";
import {
  deslocarMes,
  chaveMes,
  formatarCompetencia,
  formatarData,
  lerMes,
  nomeDia,
  somarDiasISO,
} from "@financas/core/datas";
import { formatarBRL } from "@financas/core/format";
import { cn } from "@/lib/utils";
import { CopiarDoMesAnterior } from "./copiar-anterior";
import {
  corEntrada,
  corSaida,
  MovimentoSheet,
  MovimentosLoteSheet,
  type RascunhoMovimento,
} from "./movimento-sheet";
const corSaldo = (v: number) => (v < 0 ? corSaida : "");
/** Para a busca: sem acento nem maiúsculas. */
const normalizar = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
const sinal = (m: MovimentoCaixa) =>
  m.tipo === "entrada" ? m.valor : -m.valor;

/** Como a tabela agrupa as movimentações. Fica guardado no navegador. */
type Visao = "lancamento" | "dia" | "conta";
const VISOES: Visao[] = ["lancamento", "dia", "conta"];
const CHAVE_VISAO = "caixa-visao";
const EVENTO_VISAO = "caixa-visao-mudou";

function assinarVisao(avisar: () => void) {
  window.addEventListener("storage", avisar);
  window.addEventListener(EVENTO_VISAO, avisar);
  return () => {
    window.removeEventListener("storage", avisar);
    window.removeEventListener(EVENTO_VISAO, avisar);
  };
}

function useVisao() {
  const visao = useSyncExternalStore<Visao>(
    assinarVisao,
    () => {
      const v = localStorage.getItem(CHAVE_VISAO) as Visao;
      return VISOES.includes(v) ? v : "lancamento";
    },
    () => "lancamento",
  );
  const definir = (v: Visao) => {
    localStorage.setItem(CHAVE_VISAO, v);
    window.dispatchEvent(new Event(EVENTO_VISAO));
  };
  return [visao, definir] as const;
}

type LinhaCaixa = MovimentoCaixa & { saldo: number };

/** Um dia do período com movimentação: as movimentações, totais e saldo ao fim do dia. */
type Dia = {
  data: string;
  movimentos: LinhaCaixa[];
  entradas: number;
  saidas: number;
  saldo: number;
};

/** Uma conta no agrupamento por conta: saldo inicial, movimentações e saldo final dela. */
type GrupoConta = {
  contaId: string;
  saldoInicial: number;
  movimentos: LinhaCaixa[];
  entradas: number;
  saidas: number;
  saldo: number;
};

export function CaixaView({
  caixa,
  contas,
  removidas,
  anteriores,
  dataPadrao,
  hoje,
  minimo,
}: {
  caixa: CaixaDoPeriodo;
  /** Contas do Despezzas (vazia se ele não respondeu). */
  contas: ContaCaixa[];
  /** Contas removidas do Despezzas que ainda têm movimentações no caixa. */
  removidas: ContaCaixa[];
  /** Movimentações do mês anterior, para copiar (só vendo um mês inteiro). */
  anteriores: MovimentoCaixa[];
  dataPadrao: string;
  /** Saldo ao fim de hoje, com tudo até hoje (qualquer que seja o período). */
  hoje: { data: string; saldo: number };
  /** Dia futuro com o menor saldo (null = nada registrado depois de hoje). */
  minimo: { data: string; saldo: number } | null;
}) {
  // Movimentação aberta no drawer (null = fechado).
  const [aberto, setAberto] = useState<RascunhoMovimento | null>(null);
  const [acaoPendente, startAcao] = useTransition();
  const nomeConta = (id: string) =>
    [...contas, ...removidas].find((c) => c.id === id)?.nome ??
    "Conta removida";
  // Nova movimentação: na conta filtrada; senão, na mais usada no período (só
  // entre as que ainda existem no Despezzas).
  const contaInicial = useMemo(() => {
    const existe = (id: string) => contas.some((c) => c.id === id);
    if (caixa.contaId && existe(caixa.contaId)) return caixa.contaId;
    const uso = new Map<string, number>();
    for (const m of caixa.movimentos)
      if (existe(m.contaId)) uso.set(m.contaId, (uso.get(m.contaId) ?? 0) + 1);
    return (
      [...uso].sort((a, b) => b[1] - a[1])[0]?.[0] ?? contas[0]?.id ?? ""
    );
  }, [caixa, contas]);
  const novo = () =>
    setAberto({
      tipo: "saida",
      data: dataPadrao,
      descricao: "",
      valor: null,
      contaId: contaInicial,
    });
  const novaTransferencia = () =>
    setAberto({
      tipo: "transferencia",
      data: dataPadrao,
      descricao: "",
      valor: null,
      contaId: contaInicial,
      contaDestino: contas.find((c) => c.id !== contaInicial)?.id ?? "",
    });
  // Vendo todas as contas, a transferência sai de uma e entra na outra: fica
  // fora dos totais de entradas e saídas (o saldo não muda).
  const noTotal = (m: MovimentoCaixa) =>
    caixa.contaId !== null || !m.transferencia;

  // Saldo após cada movimentação, a partir do saldo inicial.
  const { linhas, entradas, saidas, saldoFinal } = useMemo(() => {
    let saldo = caixa.saldoInicial;
    let entradas = 0;
    let saidas = 0;
    const linhas: LinhaCaixa[] = [];
    for (const m of caixa.movimentos) {
      saldo += sinal(m);
      if (caixa.contaId !== null || !m.transferencia) {
        if (m.tipo === "entrada") entradas += m.valor;
        else saidas += m.valor;
      }
      linhas.push({ ...m, saldo });
    }
    return { linhas, entradas, saidas, saldoFinal: saldo };
  }, [caixa]);

  // Filtro pela descrição, só na tela (sem ir ao banco). O saldo de cada linha
  // continua o real, calculado com todas as movimentações do período.
  const [busca, setBusca] = useState("");
  const termo = normalizar(busca.trim());
  const filtradas = useMemo(
    () =>
      termo
        ? linhas.filter((l) => normalizar(l.descricao).includes(termo))
        : linhas,
    [linhas, termo],
  );
  const totaisFiltrados = {
    entradas: filtradas.reduce(
      (t, l) => t + (l.tipo === "entrada" && noTotal(l) ? l.valor : 0),
      0,
    ),
    saidas: filtradas.reduce(
      (t, l) => t + (l.tipo === "saida" && noTotal(l) ? l.valor : 0),
      0,
    ),
  };

  // Movimentos vêm ordenados por data: agrupa os vizinhos de mesma data.
  const dias = useMemo(() => {
    // Saldo ao fim de cada dia, com todas as movimentações (mesmo filtrando).
    const saldoDoDia = new Map(linhas.map((l) => [l.data, l.saldo]));
    const dias: Dia[] = [];
    for (const m of filtradas) {
      let d = dias.at(-1);
      if (d?.data !== m.data) {
        d = { data: m.data, movimentos: [], entradas: 0, saidas: 0, saldo: 0 };
        dias.push(d);
      }
      d.movimentos.push(m);
      if (caixa.contaId !== null || !m.transferencia) {
        if (m.tipo === "entrada") d.entradas += m.valor;
        else d.saidas += m.valor;
      }
      d.saldo = saldoDoDia.get(m.data)!;
    }
    return dias;
  }, [linhas, filtradas, caixa.contaId]);

  // Por conta: cada uma com o próprio saldo, do saldo inicial dela em diante
  // (contam todas as movimentações, mesmo filtrando pela descrição).
  const grupos = useMemo(() => {
    const porConta = new Map<string, GrupoConta>();
    const grupo = (contaId: string) => {
      let g = porConta.get(contaId);
      if (!g) {
        const inicial = caixa.saldosIniciais[contaId] ?? 0;
        g = {
          contaId,
          saldoInicial: inicial,
          movimentos: [],
          entradas: 0,
          saidas: 0,
          saldo: inicial,
        };
        porConta.set(contaId, g);
      }
      return g;
    };
    for (const id of Object.keys(caixa.saldosIniciais)) grupo(id);
    const visiveis = new Set(filtradas.map((l) => l.id));
    for (const m of caixa.movimentos) {
      const g = grupo(m.contaId);
      g.saldo += sinal(m);
      if (!visiveis.has(m.id)) continue;
      if (m.tipo === "entrada") g.entradas += m.valor;
      else g.saidas += m.valor;
      g.movimentos.push({ ...m, saldo: g.saldo });
    }
    // Na ordem das contas do Despezzas; as removidas por último.
    const ordem = (id: string) => {
      const i = contas.findIndex((c) => c.id === id);
      return i < 0 ? contas.length : i;
    };
    return [...porConta.values()]
      .filter((g) => !termo || g.movimentos.length)
      .sort((a, b) => ordem(a.contaId) - ordem(b.contaId));
  }, [caixa, filtradas, termo, contas]);
  const [visao, setVisao] = useVisao();
  // Dias recolhidos no agrupamento por data.
  const [recolhidos, setRecolhidos] = useState<Set<string>>(new Set());
  const alternarDia = (data: string) =>
    setRecolhidos((atual) => {
      const novo = new Set(atual);
      if (!novo.delete(data)) novo.add(data);
      return novo;
    });
  // Seleção para excluir em lote. Só contam as visíveis (o filtro da descrição
  // esconde as outras), para nunca excluir o que não está na tela.
  const [marcados, setMarcados] = useState<Set<number>>(new Set());
  // Ids em edição em lote no drawer (null = fechado).
  const [editandoLote, setEditandoLote] = useState<number[] | null>(null);
  const selecionadas = filtradas.filter((l) => marcados.has(l.id));
  const marcar = (ids: number[], valor: boolean) =>
    setMarcados((atual) => {
      const novo = new Set(atual);
      for (const id of ids) {
        if (valor) novo.add(id);
        else novo.delete(id);
      }
      return novo;
    });
  const estadoSelecao = (ids: number[]) => {
    const n = ids.filter((id) => marcados.has(id)).length;
    return {
      checked: n > 0 && n === ids.length,
      indeterminate: n > 0 && n < ids.length,
    };
  };
  const todasVisiveis = filtradas.map((l) => l.id);
  const somaSelecao = selecionadas.reduce((t, l) => t + sinal(l), 0);

  function excluirSelecionadas() {
    const n = selecionadas.length;
    if (
      !confirm(
        `Excluir ${n === 1 ? "a movimentação selecionada" : `as ${n} movimentações selecionadas`}? Isso não pode ser desfeito.`,
      )
    )
      return;
    const ids = selecionadas.map((l) => l.id);
    startAcao(async () => {
      const r = await excluirMovimentos(ids);
      if (!r.ok) return void toast.error(r.erro);
      const k = r.dados.excluidas;
      toast.success(
        k === 1 ? "1 movimentação excluída" : `${k} movimentações excluídas`,
      );
      marcar(ids, false);
      if (aberto?.id && ids.includes(aberto.id)) setAberto(null);
    });
  }

  /** Marca como pago (ou não) as movimentações indicadas. */
  function definirPago(ids: number[], pago: boolean) {
    startAcao(async () => {
      const r = await alterarMovimentosEmLote(ids, { pago });
      if (!r.ok) return void toast.error(r.erro);
      if (ids.length > 1) {
        const k = r.dados.alteradas;
        toast.success(
          `${k === 1 ? "1 movimentação marcada" : `${k} movimentações marcadas`} como ${pago ? "paga" : "não paga"}`,
        );
      }
    });
  }

  // Grupos da visão atual (dias ou contas), para recolher todos.
  const chavesGrupos =
    visao === "dia"
      ? dias.map((d) => d.data)
      : visao === "conta"
        ? grupos.map((g) => g.contaId)
        : [];
  const todosRecolhidos =
    chavesGrupos.length > 0 && chavesGrupos.every((k) => recolhidos.has(k));
  // A coluna da conta some quando a tela já é de uma conta só.
  const mostrarConta = caixa.contaId === null && visao !== "conta";
  const colunas = mostrarConta ? 9 : 8;

  function editar(m: MovimentoCaixa) {
    if (m.transferencia)
      return setAberto({
        // Uma das pernas: excluir leva a transferência inteira.
        id: m.id,
        transferenciaId: m.transferencia.id,
        tipo: "transferencia",
        data: m.data,
        descricao: m.descricao,
        valor: m.valor,
        competencia: m.competencia,
        pago: m.pago,
        contaId: m.transferencia.de,
        contaDestino: m.transferencia.para,
      });
    setAberto({
      id: m.id,
      tipo: m.tipo,
      data: m.data,
      descricao: m.descricao,
      valor: m.valor,
      competencia: m.competencia,
      pago: m.pago,
      contaId: m.contaId,
    });
  }

  const [conciliando, setConciliando] = useState<MovimentoCaixa | null>(null);
  function desfazerConciliacao(m: MovimentoCaixa) {
    startAcao(async () => {
      const r = await desfazerConciliacaoMovimento(m.id);
      if (!r.ok) return void toast.error(r.erro);
      toast.success("Conciliação desfeita", {
        description: "A movimentação voltou a ser lançada à mão.",
      });
    });
  }

  function excluir(m: MovimentoCaixa) {
    if (
      !confirm(
        m.transferencia
          ? `Excluir a transferência "${m.descricao}" (${formatarBRL(m.valor)})? Saem a saída de ${nomeConta(m.transferencia.de)} e a entrada em ${nomeConta(m.transferencia.para)}.`
          : `Excluir "${m.descricao}" (${formatarBRL(m.valor)})?`,
      )
    )
      return;
    startAcao(async () => {
      const r = await excluirMovimento(m.id);
      if (!r.ok) return void toast.error(r.erro);
      toast.success("Movimentação excluída");
    });
  }

  const linhaMovimento = (m: LinhaCaixa) => (
    <tr
      key={m.id}
      className={cn(
        "group transition-colors hover:bg-muted/40",
        (aberto?.id === m.id ||
          (m.transferencia &&
            aberto?.transferenciaId === m.transferencia.id) ||
          marcados.has(m.id)) &&
          "bg-primary/5",
      )}
    >
      <td className="w-px py-2 pr-0 pl-3">
        <Checkbox
          checked={marcados.has(m.id)}
          onCheckedChange={(v) => marcar([m.id], v)}
          aria-label={`Selecionar ${m.descricao}`}
        />
      </td>
      <td className="px-3 py-2 whitespace-nowrap tabular-nums max-md:hidden">
        {formatarData(m.data)}
      </td>
      <td
        className={cn(
          "px-3 py-2 whitespace-nowrap tabular-nums max-md:hidden",
          // Competência igual ao mês da data fica discreta; diferente, destacada.
          m.competencia === m.data.slice(0, 7) && "text-muted-foreground",
        )}
      >
        {formatarCompetencia(m.competencia)}
      </td>
      <td className="px-3 py-2">
        {/* No celular a linha toda vira um botão de edição com data e valor. */}
        <button
          type="button"
          onClick={() => editar(m)}
          className="flex w-full flex-col text-left md:pointer-events-none"
          tabIndex={-1}
        >
          <span className="break-words">
            {m.descricao}
            <IconeVinculo vinculo={m.vinculo} />
          </span>
          {m.transferencia ? (
            <span className="flex items-center gap-1 text-xs text-muted-foreground">
              <ArrowLeftRight className="size-3 shrink-0" aria-hidden />
              Transferência: {nomeConta(m.transferencia.de)} →{" "}
              {nomeConta(m.transferencia.para)}
            </span>
          ) : (
            mostrarConta && (
              <span className="text-xs text-muted-foreground md:hidden">
                {nomeConta(m.contaId)}
              </span>
            )
          )}
          <span className="text-xs text-muted-foreground tabular-nums md:hidden">
            {formatarData(m.data)} ·{" "}
            <span
              className={cn(
                "whitespace-nowrap",
                m.tipo === "entrada" ? corEntrada : corSaida,
              )}
            >
              {m.tipo === "entrada" ? "+" : "−"} {formatarBRL(m.valor)}
            </span>
          </span>
          <span className="text-xs text-muted-foreground md:hidden">
            comp. {formatarCompetencia(m.competencia)}
          </span>
        </button>
      </td>
      {mostrarConta && (
        <td className="px-3 py-2 whitespace-nowrap text-muted-foreground max-md:hidden">
          {nomeConta(m.contaId)}
        </td>
      )}
      <td
        className={cn(
          "px-3 py-2 text-right tabular-nums max-md:hidden",
          corEntrada,
        )}
      >
        {m.tipo === "entrada" && formatarBRL(m.valor)}
      </td>
      <td
        className={cn(
          "px-3 py-2 text-right tabular-nums max-md:hidden",
          corSaida,
        )}
      >
        {m.tipo === "saida" && formatarBRL(m.valor)}
      </td>
      <td
        className={cn(
          "px-3 py-2 text-right whitespace-nowrap tabular-nums",
          corSaldo(m.saldo),
        )}
      >
        {formatarBRL(m.saldo)}
      </td>
      <td className="px-2 py-1 text-right whitespace-nowrap">
        <Button
          size="icon-sm"
          variant="ghost"
          disabled={acaoPendente}
          onClick={() => definirPago([m.id], !m.pago)}
          title={
            m.pago
              ? "Pago — clique para marcar como não pago"
              : "Não pago — clique para marcar como pago"
          }
          aria-label={`${m.pago ? "Marcar como não pago" : "Marcar como pago"}: ${m.descricao}`}
          aria-pressed={m.pago}
        >
          {m.pago ? (
            <CircleCheck className={corEntrada} />
          ) : (
            <Circle className="text-muted-foreground" />
          )}
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                size="icon-sm"
                variant="ghost"
                title="Ações"
                aria-label={`Ações de ${m.descricao}`}
              />
            }
          >
            <EllipsisVertical />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-auto min-w-36">
            <DropdownMenuItem onClick={() => editar(m)}>
              <Pencil />
              Editar
            </DropdownMenuItem>
            {/* Só a lançada à mão pode ser ligada; a conciliada pode ser solta. */}
            {m.vinculo === null && !m.transferencia && (
              <DropdownMenuItem onClick={() => setConciliando(m)}>
                <Link2 />
                Conciliar com Despezzas
              </DropdownMenuItem>
            )}
            {m.vinculo === "conciliado" && (
              <DropdownMenuItem onClick={() => desfazerConciliacao(m)}>
                <Unlink />
                Desfazer conciliação
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={() => excluir(m)}>
              <Trash2 />
              Excluir
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </td>
    </tr>
  );

  return (
    <div className="flex flex-col gap-4">
      <dl className="grid grid-cols-2 gap-2 md:grid-cols-4 md:gap-3 xl:grid-cols-6">
        <div className="rounded-xl border bg-muted/40 p-3 md:col-span-2 xl:col-span-1">
          <dt className="text-xs text-muted-foreground">Saldo hoje</dt>
          <dd
            className={cn(
              "text-base font-semibold tabular-nums md:text-lg",
              corSaldo(hoje.saldo),
            )}
          >
            {formatarBRL(hoje.saldo)}
          </dd>
          <dd className="text-[11px] text-muted-foreground">
            ao fim de {formatarData(hoje.data)}
          </dd>
        </div>
        <CaixaMinimo minimo={minimo} />
        <SaldoInicial caixa={caixa} />
        <Quadro
          rotulo="Entradas"
          valor={entradas}
          className={corEntrada}
          prefixo="+"
        />
        <Quadro
          rotulo="Saídas"
          valor={saidas}
          className={corSaida}
          prefixo="−"
        />
        <Quadro
          rotulo="Saldo final"
          valor={saldoFinal}
          className={corSaldo(saldoFinal)}
          destaque
        />
      </dl>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <h2 className="text-sm font-medium text-muted-foreground max-sm:sr-only">
            Movimentações
          </h2>
          <div
            className="flex shrink-0 gap-1 rounded-xl bg-muted p-1"
            role="radiogroup"
            aria-label="Agrupar"
          >
            {(
              [
                ["lancamento", "Sem grupos", "Lista"],
                ["dia", "Por data", "Data"],
                ["conta", "Por conta", "Conta"],
              ] as const
            ).map(([v, nome, curto]) => (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={visao === v}
                aria-label={nome}
                onClick={() => setVisao(v)}
                className={cn(
                  "rounded-lg px-3 py-0.5 text-sm whitespace-nowrap font-medium text-muted-foreground transition-colors",
                  visao === v && "bg-background text-foreground shadow-sm",
                )}
              >
                <span className="sm:hidden">{curto}</span>
                <span className="max-sm:hidden">{nome}</span>
              </button>
            ))}
          </div>
          {chavesGrupos.length > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() =>
                setRecolhidos(todosRecolhidos ? new Set() : new Set(chavesGrupos))
              }
              aria-label={todosRecolhidos ? "Expandir todos" : "Recolher todos"}
            >
              {todosRecolhidos ? <ChevronsUpDown /> : <ChevronsDownUp />}
              <span className="max-sm:hidden">
                {todosRecolhidos ? "Expandir todos" : "Recolher todos"}
              </span>
            </Button>
          )}
        </div>
        {linhas.length > 0 && (
          <div className="relative max-md:order-last max-md:w-full md:ml-auto md:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              aria-label="Filtrar pela descrição"
              placeholder="Filtrar pela descrição…"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && setBusca("")}
              className="h-8 pr-8 pl-8 [&::-webkit-search-cancel-button]:hidden"
            />
            {busca && (
              <button
                type="button"
                onClick={() => setBusca("")}
                className="absolute top-1/2 right-2 -translate-y-1/2 rounded-sm text-muted-foreground hover:text-foreground"
                aria-label="Limpar filtro"
              >
                <X className="size-4" />
              </button>
            )}
          </div>
        )}
        <div className="flex flex-wrap items-center justify-end gap-2">
          {caixa.mes && (
            <CopiarDoMesAnterior
              mes={caixa.mes}
              por={caixa.por}
              anteriores={anteriores}
              atuais={caixa.movimentos}
            />
          )}
          {contas.length > 1 && (
            <Button
              size="sm"
              variant="outline"
              onClick={novaTransferencia}
              aria-label="Transferir entre contas"
            >
              <ArrowLeftRight />
              <span className="max-sm:hidden">Transferir</span>
            </Button>
          )}
          <Button size="sm" onClick={novo} aria-label="Nova movimentação">
            <Plus />
            <span className="sm:hidden">Nova</span>
            <span className="max-sm:hidden">Nova movimentação</span>
          </Button>
        </div>
      </div>

      {selecionadas.length > 0 && (
        <div
          className="sticky top-16 z-[5] -mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-primary/50 bg-background px-3 py-2 text-sm shadow-sm max-md:top-28"
          role="region"
          aria-label="Movimentações selecionadas"
        >
          <span className="font-medium">
            {selecionadas.length === 1
              ? "1 selecionada"
              : `${selecionadas.length} selecionadas`}
          </span>
          <span
            className={cn(
              "tabular-nums",
              somaSelecao >= 0 ? corEntrada : corSaida,
            )}
          >
            {somaSelecao >= 0 ? "+" : "−"} {formatarBRL(Math.abs(somaSelecao))}
          </span>
          <div className="ml-auto flex flex-wrap justify-end gap-2">
            {/* No celular o cabeçalho com a caixa "todas" fica escondido. */}
            {selecionadas.length < todasVisiveis.length && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => marcar(todasVisiveis, true)}
              >
                Todas ({todasVisiveis.length})
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setMarcados(new Set())}
            >
              <X /> Limpar
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={acaoPendente}
              onClick={() =>
                definirPago(
                  selecionadas.map((l) => l.id),
                  true,
                )
              }
            >
              <CircleCheck /> Pago
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={acaoPendente}
              onClick={() =>
                definirPago(
                  selecionadas.map((l) => l.id),
                  false,
                )
              }
            >
              <Circle /> Não pago
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setEditandoLote(selecionadas.map((l) => l.id))}
            >
              <Pencil /> Editar
            </Button>
            <Button
              variant="destructive"
              size="sm"
              onClick={excluirSelecionadas}
            >
              <Trash2 /> Excluir
            </Button>
          </div>
        </div>
      )}

      <div className="-mt-2 overflow-hidden rounded-2xl border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-xs text-muted-foreground max-md:sr-only">
            <tr>
              <th className="w-px py-2 pr-0 pl-3">
                {todasVisiveis.length > 0 && (
                  <Checkbox
                    {...estadoSelecao(todasVisiveis)}
                    onCheckedChange={(v) => marcar(todasVisiveis, v)}
                    aria-label="Selecionar todas"
                  />
                )}
              </th>
              <th className="px-3 py-2 text-left font-medium">Data</th>
              <th className="px-3 py-2 text-left font-medium">Competência</th>
              <th className="px-3 py-2 text-left font-medium">Descrição</th>
              {mostrarConta && (
                <th className="px-3 py-2 text-left font-medium">Conta</th>
              )}
              <th className="px-3 py-2 text-right font-medium">Entrada</th>
              <th className="px-3 py-2 text-right font-medium">Saída</th>
              <th className="px-3 py-2 text-right font-medium">Saldo</th>
              <th className="w-20 px-3 py-2">
                <span className="sr-only">Ações</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y">
            <tr className="bg-muted/30 text-muted-foreground">
              <td />
              <td className="px-3 py-2 tabular-nums max-md:hidden">
                {formatarData(caixa.de)}
              </td>
              <td className="max-md:hidden" />
              <td className="px-3 py-2 italic" colSpan={mostrarConta ? 2 : 1}>
                Saldo inicial
              </td>
              <td className="max-md:hidden" colSpan={2} />
              <td
                className={cn(
                  "px-3 py-2 text-right font-medium tabular-nums",
                  corSaldo(caixa.saldoInicial),
                )}
              >
                {formatarBRL(caixa.saldoInicial)}
              </td>
              <td />
            </tr>
            {visao === "conta"
              ? grupos.map((g) => {
                  const recolhido = recolhidos.has(g.contaId);
                  return (
                    <Fragment key={g.contaId}>
                      <CabecalhoConta
                        grupo={g}
                        nome={nomeConta(g.contaId)}
                        recolhido={recolhido}
                        onAlternar={alternarDia}
                        selecao={estadoSelecao(g.movimentos.map((m) => m.id))}
                        onSelecionar={(v) =>
                          marcar(
                            g.movimentos.map((m) => m.id),
                            v,
                          )
                        }
                      />
                      {!recolhido && g.movimentos.map(linhaMovimento)}
                    </Fragment>
                  );
                })
              : visao === "dia"
              ? dias.map((d) => {
                  const recolhido = recolhidos.has(d.data);
                  return (
                    <Fragment key={d.data}>
                      <CabecalhoDia
                        dia={d}
                        mostrarConta={mostrarConta}
                        recolhido={recolhido}
                        onAlternar={alternarDia}
                        selecao={estadoSelecao(d.movimentos.map((m) => m.id))}
                        onSelecionar={(v) =>
                          marcar(
                            d.movimentos.map((m) => m.id),
                            v,
                          )
                        }
                      />
                      {!recolhido && d.movimentos.map(linhaMovimento)}
                    </Fragment>
                  );
                })
              : filtradas.map(linhaMovimento)}
            {linhas.length > 0 && !filtradas.length && (
              <tr>
                <td
                  colSpan={colunas}
                  className="px-3 py-8 text-center text-muted-foreground"
                >
                  Nenhuma movimentação com “{busca.trim()}” na descrição.
                </td>
              </tr>
            )}
            {!linhas.length && (
              <tr>
                <td
                  colSpan={colunas}
                  className="px-3 py-8 text-center text-muted-foreground"
                >
                  Nenhuma entrada ou saída neste período. Use “Nova
                  movimentação” para registrar.
                </td>
              </tr>
            )}
          </tbody>
          {termo && filtradas.length > 0 && (
            <tfoot className="border-t bg-muted/50 font-semibold">
              <tr>
                <td />
                <td className="px-3 py-2 max-md:hidden" />
                <td className="max-md:hidden" />
                <td className="px-3 py-2" colSpan={mostrarConta ? 2 : 1}>
                  Total filtrado
                  <span className="ml-1 font-normal text-muted-foreground">
                    ({filtradas.length}{" "}
                    {filtradas.length === 1 ? "movimentação" : "movimentações"})
                  </span>
                  {/* No celular as colunas de entrada e saída somem: o total vem aqui. */}
                  <span className="block text-xs font-normal tabular-nums md:hidden">
                    {totaisFiltrados.entradas > 0 && (
                      <span className={corEntrada}>
                        + {formatarBRL(totaisFiltrados.entradas)}{" "}
                      </span>
                    )}
                    {totaisFiltrados.saidas > 0 && (
                      <span className={corSaida}>
                        − {formatarBRL(totaisFiltrados.saidas)}
                      </span>
                    )}
                  </span>
                </td>
                <td
                  className={cn(
                    "px-3 py-2 text-right tabular-nums max-md:hidden",
                    corEntrada,
                  )}
                >
                  {formatarBRL(totaisFiltrados.entradas)}
                </td>
                <td
                  className={cn(
                    "px-3 py-2 text-right tabular-nums max-md:hidden",
                    corSaida,
                  )}
                >
                  {formatarBRL(totaisFiltrados.saidas)}
                </td>
                <td className="px-3 py-2" />
                <td />
              </tr>
            </tfoot>
          )}
          {!termo && linhas.length > 0 && (
            <tfoot className="border-t bg-muted/50 font-semibold">
              <tr>
                <td />
                <td className="px-3 py-2 max-md:hidden" />
                <td className="max-md:hidden" />
                <td className="px-3 py-2" colSpan={mostrarConta ? 2 : 1}>
                  Saldo final
                  {caixa.contaId === null &&
                    caixa.movimentos.some((m) => m.transferencia) && (
                      <span className="block text-xs font-normal text-muted-foreground">
                        Transferências entre contas fora das entradas e saídas
                      </span>
                    )}
                </td>
                <td
                  className={cn(
                    "px-3 py-2 text-right tabular-nums max-md:hidden",
                    corEntrada,
                  )}
                >
                  {formatarBRL(entradas)}
                </td>
                <td
                  className={cn(
                    "px-3 py-2 text-right tabular-nums max-md:hidden",
                    corSaida,
                  )}
                >
                  {formatarBRL(saidas)}
                </td>
                <td
                  className={cn(
                    "px-3 py-2 text-right tabular-nums",
                    corSaldo(saldoFinal),
                  )}
                >
                  {formatarBRL(saldoFinal)}
                </td>
                <td />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      <MovimentoSheet
        movimento={aberto}
        contas={contas}
        onClose={() => setAberto(null)}
      />
      <ConciliarMovimentoDialog
        movimento={conciliando}
        onClose={() => setConciliando(null)}
      />
      <MovimentosLoteSheet
        ids={editandoLote}
        contas={contas}
        comTransferencias={selecionadas.some((l) => l.transferencia)}
        onClose={() => setEditandoLote(null)}
        onAplicado={() => setMarcados(new Set())}
      />
    </div>
  );
}

function Quadro({
  rotulo,
  valor,
  className,
  prefixo,
  destaque,
}: {
  rotulo: string;
  valor: number;
  className?: string;
  prefixo?: string;
  destaque?: boolean;
}) {
  return (
    <div
      className={cn(
        "rounded-xl border p-3",
        destaque && "border-primary/50 bg-primary/5",
      )}
    >
      <dt className="text-xs text-muted-foreground">{rotulo}</dt>
      <dd
        className={cn(
          "text-base font-semibold tabular-nums md:text-lg",
          className,
        )}
      >
        {prefixo && valor > 0 ? `${prefixo} ` : ""}
        {formatarBRL(valor)}
      </dd>
    </div>
  );
}

/** Menor saldo previsto num dia depois de hoje, com alerta abaixo do limite. */
function CaixaMinimo({
  minimo,
}: {
  minimo: { data: string; saldo: number } | null;
}) {
  const alerta = minimo !== null && minimo.saldo < LIMITE_ALERTA_CAIXA;
  return (
    <div
      className={cn(
        "rounded-xl border bg-muted/40 p-3 md:col-span-2 xl:col-span-1",
        alerta && "border-amber-500/60 bg-amber-500/10",
      )}
    >
      <dt className="flex items-center gap-1 text-xs text-muted-foreground">
        Caixa mínimo futuro
        {alerta && (
          <TriangleAlert className="size-3.5 text-amber-600 dark:text-amber-400" />
        )}
      </dt>
      {minimo ? (
        <>
          <dd
            className={cn(
              "text-base font-semibold tabular-nums md:text-lg",
              corSaldo(minimo.saldo),
            )}
          >
            {formatarBRL(minimo.saldo)}
          </dd>
          <dd className="text-[11px] text-muted-foreground">
            em {formatarData(minimo.data)}
            {alerta && (
              <span className="block font-medium text-amber-700 dark:text-amber-400">
                Abaixo de {formatarBRL(LIMITE_ALERTA_CAIXA)}
              </span>
            )}
          </dd>
        </>
      ) : (
        <dd className="pt-1 text-sm text-muted-foreground">
          Nada registrado depois de hoje
        </dd>
      )}
    </div>
  );
}

/**
 * Saldo inicial do período: por data, o saldo final da véspera; por competência,
 * a soma das competências anteriores.
 */
function SaldoInicial({ caixa }: { caixa: CaixaDoPeriodo }) {
  const mesAnterior = formatarCompetencia(
    chaveMes(deslocarMes(lerMes(caixa.de.slice(0, 7)), -1)),
  );
  const origem =
    caixa.por === "competencia"
      ? `competências até ${mesAnterior}`
      : caixa.mes
        ? `saldo final de ${mesAnterior}`
        : `saldo final de ${formatarData(somarDiasISO(caixa.de, -1))}`;
  return (
    <div className="rounded-xl border p-3">
      <dt className="text-xs text-muted-foreground">Saldo inicial</dt>
      <dd
        className={cn(
          "text-base font-semibold tabular-nums md:text-lg",
          corSaldo(caixa.saldoInicial),
        )}
      >
        {formatarBRL(caixa.saldoInicial)}
      </dd>
      <dd className="text-[11px] text-muted-foreground">{origem}</dd>
    </div>
  );
}

/** Cabeçalho de um dia no agrupamento por data; clique recolhe as movimentações. */
function CabecalhoDia({
  dia: d,
  mostrarConta,
  recolhido,
  onAlternar,
  selecao,
  onSelecionar,
}: {
  dia: Dia;
  mostrarConta: boolean;
  recolhido: boolean;
  onAlternar: (data: string) => void;
  selecao: { checked: boolean; indeterminate: boolean };
  onSelecionar: (marcar: boolean) => void;
}) {
  const n = d.movimentos.length;
  const quantidade = `${n} ${n === 1 ? "movimentação" : "movimentações"}`;
  const seta = (
    <ChevronDown
      className={cn(
        "size-4 shrink-0 text-muted-foreground transition-transform",
        recolhido && "-rotate-90",
      )}
    />
  );
  return (
    <tr
      className="cursor-pointer bg-muted/60 font-medium hover:bg-muted"
      onClick={() => onAlternar(d.data)}
    >
      {/* A caixa marca o dia inteiro; o clique não recolhe o dia. */}
      <td className="w-px py-2 pr-0 pl-3" onClick={(e) => e.stopPropagation()}>
        <Checkbox
          {...selecao}
          onCheckedChange={onSelecionar}
          aria-label={`Selecionar as movimentações de ${formatarData(d.data)}`}
        />
      </td>
      <td className="px-3 py-2 whitespace-nowrap tabular-nums max-md:hidden">
        <span className="flex items-center gap-2">
          {seta}
          {formatarData(d.data)}
        </span>
      </td>
      <td className="max-md:hidden" />
      <td className="px-3 py-2">
        {/* O clique sobe para a linha; o botão dá acesso pelo teclado. */}
        <button
          type="button"
          aria-expanded={!recolhido}
          className="flex w-full items-center gap-2 text-left"
        >
          <span className="md:hidden">{seta}</span>
          <span className="flex min-w-0 flex-col md:flex-row md:items-baseline md:gap-2">
            <span>{nomeDia(d.data)}</span>
            <span className="text-xs font-normal text-muted-foreground">
              {quantidade}
            </span>
          </span>
        </button>
        <span className="flex flex-wrap gap-x-2 pl-6 text-xs whitespace-nowrap tabular-nums md:hidden">
          {d.entradas > 0 && (
            <span className={corEntrada}>+ {formatarBRL(d.entradas)}</span>
          )}
          {d.saidas > 0 && (
            <span className={corSaida}>− {formatarBRL(d.saidas)}</span>
          )}
        </span>
      </td>
      {mostrarConta && <td className="max-md:hidden" />}
      <td
        className={cn(
          "px-3 py-2 text-right tabular-nums max-md:hidden",
          corEntrada,
        )}
      >
        {d.entradas > 0 && formatarBRL(d.entradas)}
      </td>
      <td
        className={cn(
          "px-3 py-2 text-right tabular-nums max-md:hidden",
          corSaida,
        )}
      >
        {d.saidas > 0 && formatarBRL(d.saidas)}
      </td>
      <td
        className={cn(
          "px-3 py-2 text-right whitespace-nowrap tabular-nums",
          corSaldo(d.saldo),
        )}
      >
        {formatarBRL(d.saldo)}
      </td>
      <td />
    </tr>
  );
}

/** Cabeçalho de uma conta no agrupamento por conta; clique recolhe as movimentações. */
function CabecalhoConta({
  grupo: g,
  nome,
  recolhido,
  onAlternar,
  selecao,
  onSelecionar,
}: {
  grupo: GrupoConta;
  nome: string;
  recolhido: boolean;
  onAlternar: (contaId: string) => void;
  selecao: { checked: boolean; indeterminate: boolean };
  onSelecionar: (marcar: boolean) => void;
}) {
  const n = g.movimentos.length;
  const seta = (
    <ChevronDown
      className={cn(
        "size-4 shrink-0 text-muted-foreground transition-transform",
        recolhido && "-rotate-90",
      )}
    />
  );
  return (
    <tr
      className="cursor-pointer bg-muted/60 font-medium hover:bg-muted"
      onClick={() => onAlternar(g.contaId)}
    >
      <td className="w-px py-2 pr-0 pl-3" onClick={(e) => e.stopPropagation()}>
        {n > 0 && (
          <Checkbox
            {...selecao}
            onCheckedChange={onSelecionar}
            aria-label={`Selecionar as movimentações de ${nome}`}
          />
        )}
      </td>
      <td className="px-3 py-2 max-md:hidden">{seta}</td>
      <td className="px-3 py-2 text-xs font-normal whitespace-nowrap text-muted-foreground tabular-nums max-md:hidden">
        início {formatarBRL(g.saldoInicial)}
      </td>
      <td className="px-3 py-2">
        <button
          type="button"
          aria-expanded={!recolhido}
          className="flex w-full items-center gap-2 text-left"
        >
          <span className="md:hidden">{seta}</span>
          <Landmark className="size-4 shrink-0 text-muted-foreground" />
          <span className="flex min-w-0 flex-col md:flex-row md:items-baseline md:gap-2">
            <span>{nome}</span>
            <span className="text-xs font-normal text-muted-foreground">
              {n === 1 ? "1 movimentação" : `${n} movimentações`}
            </span>
          </span>
        </button>
        <span className="flex flex-wrap gap-x-2 pl-6 text-xs whitespace-nowrap tabular-nums md:hidden">
          <span className="text-muted-foreground">
            início {formatarBRL(g.saldoInicial)}
          </span>
          {g.entradas > 0 && (
            <span className={corEntrada}>+ {formatarBRL(g.entradas)}</span>
          )}
          {g.saidas > 0 && (
            <span className={corSaida}>− {formatarBRL(g.saidas)}</span>
          )}
        </span>
      </td>
      <td
        className={cn(
          "px-3 py-2 text-right tabular-nums max-md:hidden",
          corEntrada,
        )}
      >
        {g.entradas > 0 && formatarBRL(g.entradas)}
      </td>
      <td
        className={cn(
          "px-3 py-2 text-right tabular-nums max-md:hidden",
          corSaida,
        )}
      >
        {g.saidas > 0 && formatarBRL(g.saidas)}
      </td>
      <td
        className={cn(
          "px-3 py-2 text-right whitespace-nowrap tabular-nums",
          corSaldo(g.saldo),
        )}
      >
        {formatarBRL(g.saldo)}
      </td>
      <td />
    </tr>
  );
}

const VINCULOS = {
  importado: { Icone: CloudDownload, rotulo: "Importado do Despezzas" },
  conciliado: { Icone: Link2, rotulo: "Conciliado com o Despezzas" },
  fatura: { Icone: CreditCard, rotulo: "Fatura do cartão exportada" },
} as const;

/** Ícone ao lado da descrição: de onde o movimento veio (nada se lançado à mão). */
function IconeVinculo({ vinculo }: { vinculo: VinculoMovimento | null }) {
  if (!vinculo) return null;
  const { Icone, rotulo } = VINCULOS[vinculo];
  return (
    <Icone
      aria-label={rotulo}
      className="ml-1.5 inline size-3.5 align-[-2px] text-muted-foreground"
    >
      <title>{rotulo}</title>
    </Icone>
  );
}
