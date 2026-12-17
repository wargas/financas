"use client";

import {
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
} from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  CornerDownRight,
  EllipsisVertical,
  Loader2,
  Pencil,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { InputMoeda } from "@/components/ui/input-moeda";
import {
  definirSaldoInicial,
  excluirMovimento,
  salvarMovimento,
} from "@/lib/caixa/actions";
import type {
  CaixaDoMes,
  MovimentoCaixa,
  TipoMovimento,
} from "@/lib/caixa/tipos";
import {
  deslocarMes,
  chaveMes,
  formatarCompetencia,
  formatarData,
  lerMes,
} from "@/lib/datas";
import { formatarBRL } from "@/lib/format";
import { cn } from "@/lib/utils";
import { CopiarDoMesAnterior } from "./copiar-anterior";

const corEntrada = "text-emerald-700 dark:text-emerald-400";
const corSaida = "text-red-600 dark:text-red-400";
const corSaldo = (v: number) => (v < 0 ? corSaida : "");
const sinal = (m: MovimentoCaixa) =>
  m.tipo === "entrada" ? m.valor : -m.valor;

/** Como a tabela agrupa as movimentações. Fica guardado no navegador. */
type Visao = "lancamento" | "dia";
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
    () => (localStorage.getItem(CHAVE_VISAO) === "dia" ? "dia" : "lancamento"),
    () => "lancamento",
  );
  const definir = (v: Visao) => {
    localStorage.setItem(CHAVE_VISAO, v);
    window.dispatchEvent(new Event(EVENTO_VISAO));
  };
  return [visao, definir] as const;
}

/** Um dia do mês com movimentação: totais e saldo ao fim do dia. */
type Dia = {
  data: string;
  descricoes: string[];
  entradas: number;
  saidas: number;
  saldo: number;
};

type Rascunho = {
  id?: number;
  tipo: TipoMovimento;
  data: string;
  descricao: string;
  valor: number | null;
};

export function CaixaView({
  caixa,
  anteriores,
  dataPadrao,
}: {
  caixa: CaixaDoMes;
  /** Movimentações do mês anterior, para copiar. */
  anteriores: MovimentoCaixa[];
  dataPadrao: string;
}) {
  const vazio = (
    tipo: TipoMovimento = "saida",
    data = dataPadrao,
  ): Rascunho => ({
    tipo,
    data,
    descricao: "",
    valor: null,
  });
  const [form, setForm] = useState<Rascunho>(() => vazio());
  const [salvando, startSalvar] = useTransition();
  const [, startAcao] = useTransition();
  const descricaoRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const editando = form.id !== undefined;

  // Saldo após cada movimentação, a partir do saldo inicial.
  const { linhas, entradas, saidas, saldoFinal } = useMemo(() => {
    let saldo = caixa.saldoInicial;
    let entradas = 0;
    let saidas = 0;
    const linhas: (MovimentoCaixa & { saldo: number })[] = [];
    for (const m of caixa.movimentos) {
      saldo += sinal(m);
      if (m.tipo === "entrada") entradas += m.valor;
      else saidas += m.valor;
      linhas.push({ ...m, saldo });
    }
    return { linhas, entradas, saidas, saldoFinal: saldo };
  }, [caixa]);

  // Movimentos vêm ordenados por data: agrupa os vizinhos de mesma data.
  const dias = useMemo(() => {
    const dias: Dia[] = [];
    for (const m of linhas) {
      let d = dias.at(-1);
      if (d?.data !== m.data) {
        d = { data: m.data, descricoes: [], entradas: 0, saidas: 0, saldo: 0 };
        dias.push(d);
      }
      d.descricoes.push(m.descricao);
      if (m.tipo === "entrada") d.entradas += m.valor;
      else d.saidas += m.valor;
      d.saldo = m.saldo;
    }
    return dias;
  }, [linhas]);
  const [visao, setVisao] = useVisao();

  function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (!form.descricao.trim()) return void toast.error("Informe a descrição");
    if (!form.valor) return void toast.error("Informe o valor");
    startSalvar(async () => {
      const r = await salvarMovimento({ ...form, valor: form.valor! });
      if (!r.ok) return void toast.error(r.erro);
      toast.success(
        editando
          ? "Movimentação atualizada"
          : form.tipo === "entrada"
            ? "Entrada registrada"
            : "Saída registrada",
      );
      // Mantém tipo e data para lançar a próxima em sequência.
      setForm(vazio(form.tipo, editando ? dataPadrao : form.data));
      descricaoRef.current?.focus();
    });
  }

  function editar(m: MovimentoCaixa) {
    setForm({
      id: m.id,
      tipo: m.tipo,
      data: m.data,
      descricao: m.descricao,
      valor: m.valor,
    });
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    descricaoRef.current?.focus();
  }

  function excluir(m: MovimentoCaixa) {
    if (!confirm(`Excluir "${m.descricao}" (${formatarBRL(m.valor)})?`)) return;
    startAcao(async () => {
      const r = await excluirMovimento(m.id);
      if (!r.ok) return void toast.error(r.erro);
      toast.success("Movimentação excluída");
      if (form.id === m.id) setForm(vazio());
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <dl className="grid grid-cols-2 gap-2 md:grid-cols-4 md:gap-3">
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

      <form
        ref={formRef}
        onSubmit={salvar}
        className={cn(
          "flex flex-col gap-2 rounded-2xl border bg-card p-3 md:flex-row md:items-end",
          editando && "border-primary",
        )}
        aria-label={editando ? "Editar movimentação" : "Nova movimentação"}
      >
        <div
          className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1 md:w-52"
          role="radiogroup"
          aria-label="Tipo"
        >
          {(
            [
              ["entrada", "Entrada", ArrowDownLeft],
              ["saida", "Saída", ArrowUpRight],
            ] as const
          ).map(([t, nome, Icone]) => (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={form.tipo === t}
              onClick={() => setForm((f) => ({ ...f, tipo: t }))}
              className={cn(
                "flex items-center justify-center gap-1 rounded-lg py-1 text-sm font-medium text-muted-foreground transition-colors",
                form.tipo === t && "bg-background shadow-sm",
                form.tipo === t && (t === "entrada" ? corEntrada : corSaida),
              )}
            >
              <Icone className="size-4" /> {nome}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-[auto_1fr] gap-2 md:contents">
          <Input
            type="date"
            aria-label="Data"
            value={form.data}
            onChange={(e) => setForm((f) => ({ ...f, data: e.target.value }))}
            className="md:w-40"
            required
          />
          <InputMoeda
            aria-label="Valor"
            value={form.valor}
            onValueChange={(valor) => setForm((f) => ({ ...f, valor }))}
            className="md:order-last md:w-40"
          />
        </div>
        <Input
          ref={descricaoRef}
          aria-label="Descrição"
          placeholder={
            form.tipo === "entrada"
              ? "Ex.: venda, pix recebido…"
              : "Ex.: mercado, conta de luz…"
          }
          value={form.descricao}
          onChange={(e) =>
            setForm((f) => ({ ...f, descricao: e.target.value }))
          }
          maxLength={200}
          className="md:flex-1"
        />
        <div className="flex gap-2 md:order-last">
          <Button
            type="submit"
            disabled={salvando}
            className="flex-1 md:flex-none"
          >
            {salvando ? <Loader2 className="animate-spin" /> : <Check />}
            {editando ? "Salvar" : "Adicionar"}
          </Button>
          {editando && (
            <Button
              type="button"
              variant="ghost"
              onClick={() => setForm(vazio())}
            >
              <X /> Cancelar
            </Button>
          )}
        </div>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <h2 className="text-sm font-medium text-muted-foreground max-sm:sr-only">
            Movimentações
          </h2>
          <div
            className="flex shrink-0 gap-1 rounded-xl bg-muted p-1"
            role="radiogroup"
            aria-label="Mostrar"
          >
            {(
              [
                ["lancamento", "Por lançamento", "Lançamento"],
                ["dia", "Por dia", "Dia"],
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
        </div>
        <CopiarDoMesAnterior
          mes={caixa.mes}
          anteriores={anteriores}
          atuais={caixa.movimentos}
        />
      </div>

      <div className="-mt-2 overflow-hidden rounded-2xl border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-xs text-muted-foreground max-md:sr-only">
            <tr>
              <th className="px-3 py-2 text-left font-medium">Data</th>
              <th className="px-3 py-2 text-left font-medium">Descrição</th>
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
              <td className="px-3 py-2 tabular-nums max-md:hidden">
                {formatarData(`${caixa.mes}-01`)}
              </td>
              <td className="px-3 py-2 italic" colSpan={1}>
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
            {visao === "dia" &&
              dias.map((d) => <LinhaDia key={d.data} dia={d} />)}
            {visao === "lancamento" &&
              linhas.map((m) => (
                <tr
                  key={m.id}
                  className={cn(
                    "group transition-colors hover:bg-muted/40",
                    form.id === m.id && "bg-primary/5",
                  )}
                >
                  <td className="px-3 py-2 whitespace-nowrap tabular-nums max-md:hidden">
                    {formatarData(m.data)}
                  </td>
                  <td className="px-3 py-2">
                    {/* No celular a linha toda vira um botão de edição com data e valor. */}
                    <button
                      type="button"
                      onClick={() => editar(m)}
                      className="flex w-full flex-col text-left md:pointer-events-none"
                      tabIndex={-1}
                    >
                      <span className="break-words">{m.descricao}</span>
                      <span className="text-xs text-muted-foreground tabular-nums md:hidden">
                        {formatarData(m.data)} ·{" "}
                        <span
                          className={cn(
                            "whitespace-nowrap",
                            m.tipo === "entrada" ? corEntrada : corSaida,
                          )}
                        >
                          {m.tipo === "entrada" ? "+" : "−"}{" "}
                          {formatarBRL(m.valor)}
                        </span>
                      </span>
                    </button>
                  </td>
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
                      <DropdownMenuContent
                        align="end"
                        className="w-auto min-w-36"
                      >
                        <DropdownMenuItem onClick={() => editar(m)}>
                          <Pencil />
                          Editar
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          variant="destructive"
                          onClick={() => excluir(m)}
                        >
                          <Trash2 />
                          Excluir
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </td>
                </tr>
              ))}
            {!linhas.length && (
              <tr>
                <td
                  colSpan={6}
                  className="px-3 py-8 text-center text-muted-foreground"
                >
                  Nenhuma entrada ou saída neste mês. Use o formulário acima
                  para registrar.
                </td>
              </tr>
            )}
          </tbody>
          {linhas.length > 0 && (
            <tfoot className="border-t bg-muted/50 font-semibold">
              <tr>
                <td className="px-3 py-2 max-md:hidden" />
                <td className="px-3 py-2">Saldo final</td>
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

/** Quadro do saldo inicial: mostra se é informado ou calculado e permite editar. */
function SaldoInicial({ caixa }: { caixa: CaixaDoMes }) {
  const [editando, setEditando] = useState(false);
  const [valor, setValor] = useState<number | null>(caixa.saldoInicial);
  const [pendente, start] = useTransition();
  const mesAnterior = formatarCompetencia(
    chaveMes(deslocarMes(lerMes(caixa.mes), -1)),
  );

  function gravar(v: number | null, mensagem?: string) {
    start(async () => {
      const r = await definirSaldoInicial(caixa.mes, v);
      if (!r.ok) return void toast.error(r.erro);
      toast.success(
        mensagem ??
          (v === null
            ? "Saldo inicial volta a ser calculado"
            : "Saldo inicial salvo"),
      );
      setEditando(false);
    });
  }

  if (editando)
    return (
      <form
        className="flex flex-col gap-1.5 rounded-xl border border-primary p-3"
        onSubmit={(e) => {
          e.preventDefault();
          gravar(valor ?? 0);
        }}
      >
        <label
          htmlFor="saldo-inicial"
          className="text-xs text-muted-foreground"
        >
          Saldo inicial
        </label>
        <InputMoeda
          id="saldo-inicial"
          value={valor}
          onValueChange={setValor}
          autoFocus
          className="h-8"
        />
        <div className="flex gap-1">
          <Button type="submit" size="xs" disabled={pendente}>
            {pendente ? <Loader2 className="animate-spin" /> : <Check />} Salvar
          </Button>
          <Button
            type="button"
            size="xs"
            variant="ghost"
            onClick={() => setEditando(false)}
          >
            Cancelar
          </Button>
        </div>
      </form>
    );

  return (
    <div className="relative rounded-xl border p-3">
      <dt className="text-xs text-muted-foreground">Saldo inicial</dt>
      <dd
        className={cn(
          "text-base font-semibold tabular-nums md:text-lg",
          corSaldo(caixa.saldoInicial),
        )}
      >
        {formatarBRL(caixa.saldoInicial)}
      </dd>
      <dd className="text-[11px] text-muted-foreground">
        {caixa.saldoInformado ? (
          <button
            type="button"
            className="inline-flex items-start gap-1 text-left underline-offset-2 hover:underline"
            onClick={() => gravar(null)}
            disabled={pendente}
            title={`Usar o saldo final de ${mesAnterior}`}
          >
            <RotateCcw className="mt-0.5 size-3 shrink-0" /> informado · usar
            automático
          </button>
        ) : (
          `automático · saldo final de ${mesAnterior}`
        )}
      </dd>
      {/* Grava o saldo final do mês anterior como saldo inicial deste mês. */}
      {!(
        caixa.saldoInformado && caixa.saldoInicial === caixa.saldoFinalAnterior
      ) && (
        <dd className="mt-1.5">
          <Button
            size="xs"
            variant="outline"
            className="h-auto max-w-full items-start py-1 text-left whitespace-normal"
            disabled={pendente}
            onClick={() =>
              gravar(
                caixa.saldoFinalAnterior,
                `Saldo inicial = saldo final de ${mesAnterior} (${formatarBRL(caixa.saldoFinalAnterior)})`,
              )
            }
            title={
              caixa.saldoInformado
                ? `Trocar ${formatarBRL(caixa.saldoInicial)} pelo saldo final de ${mesAnterior}: ${formatarBRL(caixa.saldoFinalAnterior)}`
                : `Fixar ${formatarBRL(caixa.saldoFinalAnterior)} (saldo final de ${mesAnterior}) como saldo inicial informado`
            }
          >
            {pendente ? (
              <Loader2 className="animate-spin" />
            ) : (
              <CornerDownRight />
            )}
            <span>
              <span className="md:hidden">Usar saldo anterior</span>
              <span className="max-md:hidden">
                Usar saldo final de {mesAnterior}
              </span>
              {caixa.saldoInformado &&
                ` (${formatarBRL(caixa.saldoFinalAnterior)})`}
            </span>
          </Button>
        </dd>
      )}
      <Button
        size="icon-xs"
        variant="ghost"
        className="absolute top-2 right-2"
        title="Informar saldo inicial"
        aria-label="Informar saldo inicial"
        onClick={() => {
          setValor(caixa.saldoInicial);
          setEditando(true);
        }}
      >
        <Pencil />
      </Button>
    </div>
  );
}

function LinhaDia({ dia: d }: { dia: Dia }) {
  const n = d.descricoes.length;
  const resumo = d.descricoes.join(", ");
  return (
    <tr className="transition-colors hover:bg-muted/40">
      <td className="px-3 py-2 whitespace-nowrap tabular-nums max-md:hidden">
        {formatarData(d.data)}
      </td>
      <td className="px-3 py-2">
        <span className="font-medium tabular-nums md:hidden">
          {formatarData(d.data)}
        </span>
        <span
          className="line-clamp-2 break-words text-muted-foreground max-md:text-xs"
          title={resumo}
        >
          {resumo}
          {n > 1 && <span className="text-xs"> ({n})</span>}
        </span>
        <span className="flex gap-2 text-xs tabular-nums md:hidden">
          {d.entradas > 0 && (
            <span className={corEntrada}>+ {formatarBRL(d.entradas)}</span>
          )}
          {d.saidas > 0 && (
            <span className={corSaida}>− {formatarBRL(d.saidas)}</span>
          )}
        </span>
      </td>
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
