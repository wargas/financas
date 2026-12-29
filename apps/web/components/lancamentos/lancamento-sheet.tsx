"use client";

import { useMemo, useState, useTransition } from "react";
import { Banknote, CreditCard, Landmark, Loader2, Repeat } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { InputMoeda } from "@/components/ui/input-moeda";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { TagsInput } from "@/components/tags-input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { competenciaDe, deslocamentoCompetencia, formatarCompetencia } from "@financas/core/datas";
import type { OpcaoCategoria } from "@financas/core/categorias/tipos";
import type { FormaPagamento, TipoCategoria } from "@financas/core/db/schema";
import { dividirValor, faturaSugerida, faturasSeguidas, mesDaFatura, somarMesesFatura } from "@financas/core/faturas/ciclo";
import { formatarBRL } from "@financas/core/format";
import { excluirLancamento, salvarLancamento } from "@/lib/lancamentos/actions";
import {
  FORMAS_PAGAMENTO_ROTULO,
  nomeDaOrigem,
  OPCOES_FORMA_PAGAMENTO,
  type LancamentoLinha,
  type OrigemLancamento,
} from "@financas/core/lancamentos/tipos";
import { useAdicionarAoCaixa } from "./use-adicionar-caixa";
import { regraPara } from "@financas/core/regras/aplicar";
import { useRegrasCategorizacao } from "./use-regras";

/** `undefined` = fechado; objeto sem id = novo lançamento (com padrões opcionais). */
export type LancamentoEmEdicao = Partial<LancamentoLinha>;

const RECORRENCIA = { unico: "Pagamento único", recorrente: "Recorrente (todo mês)" };

const RELATIVO: Record<number, string> = { [-1]: "mês anterior", 0: "mês da data", 1: "mês seguinte" };
const rotuloDeslocamento = (n: number) =>
  RELATIVO[n] ?? (n > 0 ? `${n} meses depois` : `${-n} meses antes`);

export function LancamentoSheet({
  lancamento,
  categorias,
  tagsExistentes,
  origens,
  dataPadrao,
  onClose,
}: {
  lancamento: LancamentoEmEdicao | undefined;
  categorias: OpcaoCategoria[];
  tagsExistentes: string[];
  /** Contas e cartões do Despezzas que podem ficar ligados ao lançamento. */
  origens: OrigemLancamento[];
  dataPadrao: string;
  onClose: () => void;
}) {
  return (
    <Sheet open={lancamento !== undefined} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="overflow-y-auto max-sm:data-[side=right]:w-full">
        {lancamento && (
          <Formulario
            key={lancamento.id ?? "novo"}
            inicial={lancamento}
            categorias={categorias}
            tagsExistentes={tagsExistentes}
            origens={origens}
            dataPadrao={dataPadrao}
            onClose={onClose}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}

function Formulario({
  inicial,
  categorias,
  tagsExistentes,
  origens,
  dataPadrao,
  onClose,
}: {
  inicial: LancamentoEmEdicao;
  categorias: OpcaoCategoria[];
  tagsExistentes: string[];
  origens: OrigemLancamento[];
  dataPadrao: string;
  onClose: () => void;
}) {
  const editando = inicial.id !== undefined;
  const daSerie = editando && !!inicial.serieId;
  const [adicionandoCaixa, adicionarAoCaixa] = useAdicionarAoCaixa();

  const [tipo, setTipo] = useState<TipoCategoria>(inicial.tipo ?? "despesa");
  const [categoriaId, setCategoriaId] = useState(inicial.categoriaId ? String(inicial.categoriaId) : "");
  const [descricao, setDescricao] = useState(inicial.descricao ?? "");
  // Categoria escolhida à mão (ou que já vinha no lançamento): a regra não a troca sozinha.
  const [categoriaManual, setCategoriaManual] = useState(editando || !!inicial.categoriaId);
  const regras = useRegrasCategorizacao();
  const [valor, setValor] = useState<number | null>(inicial.valor ?? null);
  const [data, setData] = useState(inicial.data ?? dataPadrao);
  // Competência guardada como distância da data: acompanha a data se ela mudar.
  const [deslocamento, setDeslocamento] = useState(() =>
    inicial.data && inicial.competencia ? deslocamentoCompetencia(inicial.data, inicial.competencia) : 0,
  );
  const [recorrente, setRecorrente] = useState(inicial.recorrente ?? false);
  const [meses, setMeses] = useState("12");
  const [pago, setPago] = useState(inicial.pago ?? false);
  const [semEfeito, setSemEfeito] = useState(inicial.semEfeito ?? false);
  const [formaPagamento, setFormaPagamento] = useState<FormaPagamento>(inicial.formaPagamento ?? "a_vista");
  const [origemId, setOrigemId] = useState<string | null>(inicial.origemId ?? null);
  // Faturas escolhidas à mão; null = a sugerida pelo ciclo do cartão (acompanha data e cartão).
  const [faturasEscolhidas, setFaturasEscolhidas] = useState<string[] | null>(
    inicial.faturas?.length ? inicial.faturas : null,
  );
  const [observacao, setObservacao] = useState(inicial.observacao ?? "");
  const [tags, setTags] = useState<string[]>(inicial.tags ?? []);
  const [aplicarNaSerie, setAplicarNaSerie] = useState(false);
  const [pendente, startTransition] = useTransition();

  const opcoes = useMemo(() => categorias.filter((c) => c.tipo === tipo), [categorias, tipo]);
  // Regra de categorização que vale para a descrição e o tipo (com a categoria existindo).
  const regra = useMemo(() => {
    const r = descricao.trim() ? regraPara(descricao, tipo, regras) : null;
    return r && opcoes.some((c) => c.id === r.categoriaId) ? r : null;
  }, [descricao, tipo, regras, opcoes]);
  // Sem escolha à mão, a categoria segue a regra enquanto se digita.
  const categoriaEfetiva = !categoriaManual && regra ? String(regra.categoriaId) : categoriaId;
  const nomeDaCategoria = (id: number) => categorias.find((c) => c.id === id)?.nome;
  const itensCategoria = useMemo(
    () => Object.fromEntries(opcoes.map((c) => [String(c.id), c.nome])),
    [opcoes],
  );

  const dataValida = /^\d{4}-\d{2}-\d{2}$/.test(data);
  const itensCompetencia = useMemo(() => {
    const ns = new Set([-2, -1, 0, 1, 2, deslocamento]);
    return Object.fromEntries(
      [...ns]
        .sort((a, b) => a - b)
        .map((n) => [
          String(n),
          dataValida ? `${formatarCompetencia(competenciaDe(data, n))} · ${rotuloDeslocamento(n)}` : rotuloDeslocamento(n),
        ]),
    );
  }, [data, dataValida, deslocamento]);

  // Cartão → cartões de crédito; à vista → contas. O vínculo atual continua na lista
  // mesmo que a conta tenha saído do Despezzas.
  const tipoOrigem = formaPagamento === "cartao" ? "cartao" : "conta";
  const origemPorId = useMemo(() => new Map(origens.map((o) => [o.id, o])), [origens]);
  const itensOrigem = useMemo(() => {
    const itens: Record<string, string> = {
      nenhuma: tipoOrigem === "cartao" ? "Nenhum cartão" : "Nenhuma conta",
      ...Object.fromEntries(origens.filter((o) => o.tipo === tipoOrigem).map((o) => [o.id, o.nome])),
    };
    if (origemId && !itens[origemId]) itens[origemId] = nomeDaOrigem(origemId, origemPorId)!;
    return itens;
  }, [origens, origemPorId, tipoOrigem, origemId]);

  // Fatura do cartão: numa compra nova, a sugerida (ciclo da data, nunca antes da
  // aberta); num lançamento que já existia sem fatura, a do ciclo da data.
  const cartao = formaPagamento === "cartao" && origemId ? origemPorId.get(origemId) : undefined;
  const faturaAuto =
    cartao?.tipo === "cartao" && dataValida
      ? editando
        ? cartao.ciclo
          ? mesDaFatura(data, cartao.ciclo)
          : (cartao.faturaAberta ?? null)
        : faturaSugerida(data, cartao)
      : null;
  const noCartao = cartao?.tipo === "cartao";
  const faturas = noCartao ? (faturasEscolhidas ?? (faturaAuto ? [faturaAuto] : [])) : [];
  // Meses à escolha: dois antes e treze depois da primeira fatura, mais as marcadas e a aberta.
  const baseFatura = (faturas.length ? [...faturas].sort()[0] : null) ?? (dataValida ? data.slice(0, 7) : null);
  const mesesFatura = baseFatura
    ? [...new Set([...Array.from({ length: 16 }, (_, i) => somarMesesFatura(baseFatura, i - 2)), ...faturas, ...(cartao?.faturaAberta ? [cartao.faturaAberta] : [])])].sort()
    : [];
  // `faturas` é a fatura de cada parcela, em ordem; um mês pode repetir (parcelas
  // antecipadas). Desmarcar tira todas as parcelas daquele mês.
  function alternarFatura(m: string) {
    const novas = faturas.includes(m) ? faturas.filter((f) => f !== m) : [...faturas, m].sort();
    if (novas.length) setFaturasEscolhidas(novas); // ao menos uma
  }
  const parcelasNoMes = (m: string) => faturas.filter((f) => f === m).length;
  function parcelarEm(n: number) {
    const primeira = (faturas.length ? [...faturas].sort()[0] : null) ?? faturaAuto;
    if (primeira && n >= 1 && n <= 48) setFaturasEscolhidas(faturasSeguidas(primeira, n));
  }
  // Prévia da divisão do valor entre as faturas.
  const partes = faturas.length > 1 && valor ? dividirValor(Math.round(valor * 100), faturas.length) : [];
  const divisao = !partes.length
    ? null
    : partes[0] === partes.at(-1)
      ? `${partes.length}× ${formatarBRL(partes[0] / 100)}`
      : `${formatarBRL(partes[0] / 100)} na 1ª e ${formatarBRL(partes.at(-1)! / 100)} nas outras`;

  function trocarForma(nova: FormaPagamento) {
    setFormaPagamento(nova);
    // Conta não serve para compra no cartão (nem cartão para à vista).
    const o = origemId ? origemPorId.get(origemId) : undefined;
    if (o && o.tipo !== (nova === "cartao" ? "cartao" : "conta")) setOrigemId(null);
  }

  function trocarTipo(novo: TipoCategoria) {
    setTipo(novo);
    if (!categorias.some((c) => String(c.id) === categoriaId && c.tipo === novo)) setCategoriaId("");
  }

  function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (!categoriaEfetiva) return void toast.error("Escolha a categoria");
    if (!valor) return void toast.error("Informe o valor");
    startTransition(async () => {
      const r = await salvarLancamento({
        id: inicial.id,
        descricao,
        categoriaId: Number(categoriaEfetiva),
        valor: valor ?? 0,
        data,
        competencia: competenciaDe(data, deslocamento),
        recorrente,
        meses: recorrente && !editando ? Number(meses) : undefined,
        pago,
        semEfeito,
        formaPagamento,
        origemId,
        // Cartão que saiu do Despezzas: mantém a fatura que estiver guardada.
        faturas: formaPagamento === "cartao" && origemId ? (cartao ? faturas : undefined) : null,
        observacao,
        tags,
        aplicarNaSerie: daSerie && aplicarNaSerie,
      });
      if (!r.ok) return void toast.error(r.erro);
      toast.success(editando ? "Lançamento atualizado" : recorrente ? `${meses} lançamentos criados` : "Lançamento criado");
      onClose();
    });
  }

  function excluir(escopo: "este" | "proximos") {
    const msg =
      escopo === "proximos"
        ? "Excluir este lançamento e todas as próximas parcelas da série?"
        : "Excluir este lançamento?";
    if (!inicial.id || !confirm(msg)) return;
    startTransition(async () => {
      const r = await excluirLancamento(inicial.id!, escopo);
      if (!r.ok) return void toast.error(r.erro);
      toast.success("Lançamento excluído");
      onClose();
    });
  }

  return (
    <form onSubmit={salvar} className="flex min-h-full flex-col">
      <SheetHeader>
        <SheetTitle>{editando ? "Editar lançamento" : "Novo lançamento"}</SheetTitle>
        <SheetDescription>
          {daSerie
            ? `Parcela ${inicial.parcela} de ${inicial.totalParcelas} de um lançamento recorrente.`
            : "Registre uma receita ou despesa."}
          {inicial.importado && " Importado do Despezzas."}
        </SheetDescription>
      </SheetHeader>

      <div className="flex flex-col gap-4 px-4">
        <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1" role="radiogroup" aria-label="Tipo">
          {(["despesa", "receita"] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={tipo === t}
              onClick={() => trocarTipo(t)}
              className={cn(
                "rounded-md py-1.5 text-sm font-medium text-muted-foreground transition-colors",
                tipo === t && "bg-background text-foreground shadow-sm",
              )}
            >
              {t === "despesa" ? "Despesa" : "Receita"}
            </button>
          ))}
        </div>

        <div className="grid gap-2">
          <Label htmlFor="l-desc">Descrição</Label>
          <Input id="l-desc" value={descricao} onChange={(e) => setDescricao(e.target.value)} required />
        </div>

        <div className="grid gap-2">
          <Label>Categoria</Label>
          <Select
            items={itensCategoria}
            value={categoriaEfetiva || null}
            onValueChange={(v) => {
              setCategoriaId(String(v ?? ""));
              setCategoriaManual(true);
            }}
          >
            <SelectTrigger className="w-full">
              <SelectValue placeholder={opcoes.length ? "Escolha…" : "Cadastre uma categoria primeiro"} />
            </SelectTrigger>
            <SelectContent>
              {opcoes.map((c) => (
                <SelectItem key={c.id} value={String(c.id)}>
                  {c.nome}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {regra &&
            (String(regra.categoriaId) === categoriaEfetiva ? (
              !categoriaManual && (
                <p className="text-xs text-muted-foreground">
                  Pela regra “{regra.termo}”. Escolha outra para trocar.
                </p>
              )
            ) : (
              <p className="flex flex-wrap items-center gap-x-1 text-xs text-muted-foreground">
                A regra “{regra.termo}” sugere {nomeDaCategoria(regra.categoriaId)}.
                <button
                  type="button"
                  className="font-medium text-foreground underline underline-offset-2"
                  onClick={() => {
                    setCategoriaId(String(regra.categoriaId));
                    setCategoriaManual(true);
                  }}
                >
                  Usar
                </button>
              </p>
            ))}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-2">
            <Label htmlFor="l-valor">Valor</Label>
            <InputMoeda id="l-valor" value={valor} onValueChange={setValor} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="l-data">{recorrente && !editando ? "Primeira data" : "Data"}</Label>
            <Input id="l-data" type="date" value={data} onChange={(e) => setData(e.target.value)} required />
          </div>
        </div>

        <div className="grid gap-2">
          <Label>Competência</Label>
          <Select
            items={itensCompetencia}
            value={String(deslocamento)}
            onValueChange={(v) => setDeslocamento(Number(v ?? 0))}
          >
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(itensCompetencia).map(([n, rotulo]) => (
                <SelectItem key={n} value={n}>
                  {rotulo}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <span className="text-xs text-muted-foreground">
            Mês em que conta no planejamento. Ex.: salário pago no fim do mês anterior → mês seguinte.
            {recorrente && !editando && " Vale para todas as parcelas."}
          </span>
        </div>

        <div className="grid gap-2">
          <Label>Recorrência</Label>
          <Select
            items={RECORRENCIA}
            value={recorrente ? "recorrente" : "unico"}
            onValueChange={(v) => setRecorrente(v === "recorrente")}
            disabled={editando}
          >
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="unico">Pagamento único</SelectItem>
              <SelectItem value="recorrente">Recorrente (todo mês)</SelectItem>
            </SelectContent>
          </Select>
          {recorrente && !editando && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Repeat className="size-4" />
              Repetir por
              <Input
                type="number"
                min={2}
                max={120}
                value={meses}
                onChange={(e) => setMeses(e.target.value)}
                className="h-7 w-16"
                aria-label="Quantidade de meses"
              />
              meses
            </div>
          )}
        </div>

        <div className="grid gap-2">
          <Label id="l-forma">{tipo === "receita" ? "Forma de recebimento" : "Forma de pagamento"}</Label>
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1" role="radiogroup" aria-labelledby="l-forma">
            {OPCOES_FORMA_PAGAMENTO.map((f) => (
              <button
                key={f}
                type="button"
                role="radio"
                aria-checked={formaPagamento === f}
                onClick={() => trocarForma(f)}
                className={cn(
                  "flex items-center justify-center gap-1.5 rounded-md py-1.5 text-sm font-medium text-muted-foreground transition-colors",
                  formaPagamento === f && "bg-background text-foreground shadow-sm",
                )}
              >
                {f === "cartao" ? <CreditCard className="size-4" /> : <Banknote className="size-4" />}
                {FORMAS_PAGAMENTO_ROTULO[f]}
              </button>
            ))}
          </div>
        </div>

        {(origens.length > 0 || origemId) && (
          <div className="grid gap-2">
            <Label>{tipoOrigem === "cartao" ? "Cartão" : "Conta"}</Label>
            <Select
              items={itensOrigem}
              value={origemId ?? "nenhuma"}
              onValueChange={(v) => {
                setOrigemId(!v || v === "nenhuma" ? null : String(v));
                setFaturasEscolhidas(null); // outro cartão: volta para a fatura sugerida
              }}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(itensOrigem).map(([id, nome]) => (
                  <SelectItem key={id} value={id}>
                    {nome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <span className="text-xs text-muted-foreground">
              {tipoOrigem === "cartao" ? "Cartão de crédito" : "Conta"} do Despezzas por onde passou.
              {recorrente && !editando && " Vale para todas as parcelas."}
            </span>
          </div>
        )}

        {noCartao && mesesFatura.length > 0 && (
          <div className="grid gap-2">
            <div className="flex items-center justify-between gap-2">
              <Label id="l-faturas">{recorrente && !editando ? "Faturas da 1ª parcela" : "Faturas"}</Label>
              <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                Parcelas
                <Input
                  type="number"
                  min={1}
                  max={48}
                  value={faturas.length || 1}
                  onChange={(e) => parcelarEm(Number(e.target.value))}
                  className="h-7 w-14"
                  aria-describedby="l-faturas-ajuda"
                />
              </label>
            </div>
            <div role="group" aria-labelledby="l-faturas" className="grid grid-cols-4 gap-1">
              {mesesFatura.map((m) => {
                const marcada = faturas.includes(m);
                return (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={marcada}
                    onClick={() => alternarFatura(m)}
                    className={cn(
                      "relative rounded-md border py-1 text-xs tabular-nums transition-colors outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring",
                      marcada && "border-primary bg-primary text-primary-foreground hover:bg-primary/90",
                    )}
                  >
                    {formatarCompetencia(m)}
                    {parcelasNoMes(m) > 1 && ` ×${parcelasNoMes(m)}`}
                    {m === cartao?.faturaAberta && <span className="sr-only"> (aberta)</span>}
                    {m === cartao?.faturaAberta && (
                      <span
                        className={cn(
                          "absolute top-0.5 right-0.5 size-1.5 rounded-full",
                          marcada ? "bg-primary-foreground" : "bg-amber-500",
                        )}
                        aria-hidden
                      />
                    )}
                  </button>
                );
              })}
            </div>
            <span id="l-faturas-ajuda" className="text-xs text-muted-foreground">
              Meses de vencimento das faturas em que a compra entra; o ponto marca a aberta e “×2” uma fatura com
              parcelas antecipadas (antecipe pela página da fatura). Parcelada: marque uma fatura por
              parcela (ou informe as parcelas) e o valor é dividido entre elas{divisao ? ` (${divisao})` : ""}.
              {recorrente && !editando && " Cada parcela seguinte da recorrência vai para as faturas dos meses seguintes."}
              {daSerie && " Com “aplicar às próximas”, as seguintes vão para as faturas dos meses seguintes."}
            </span>
          </div>
        )}

        <div className="flex items-center justify-between rounded-lg border p-3">
          <div className="grid gap-0.5">
            <Label htmlFor="l-pago">{tipo === "receita" ? "Já foi recebido" : "Já foi pago"}</Label>
            {recorrente && !editando && (
              <span className="text-xs text-muted-foreground">Vale só para a primeira parcela.</span>
            )}
          </div>
          <Switch id="l-pago" checked={pago} onCheckedChange={setPago} />
        </div>

        <div className="flex items-center justify-between gap-3 rounded-lg border p-3">
          <div className="grid gap-0.5">
            <Label htmlFor="l-sem-efeito">Sem efeito</Label>
            <span className="text-xs text-muted-foreground">
              Fica registrado com o valor, mas não entra em nenhum total, saldo, meta ou relatório.
              {recorrente && !editando && " Vale para todas as parcelas."}
            </span>
          </div>
          <Switch id="l-sem-efeito" checked={semEfeito} onCheckedChange={setSemEfeito} />
        </div>

        <div className="grid gap-2">
          <Label htmlFor="l-tags">Tags</Label>
          <TagsInput id="l-tags" value={tags} onChange={setTags} sugestoes={tagsExistentes} />
          <span className="text-xs text-muted-foreground">
            Enter ou vírgula para adicionar.{recorrente && !editando && " Vale para todas as parcelas."}
          </span>
        </div>

        <div className="grid gap-2">
          <Label htmlFor="l-obs">Observação</Label>
          <Textarea id="l-obs" value={observacao} onChange={(e) => setObservacao(e.target.value)} rows={3} />
        </div>

        {daSerie && (
          <label className="flex items-start gap-2 text-sm">
            <Checkbox checked={aplicarNaSerie} onCheckedChange={(v) => setAplicarNaSerie(v === true)} className="mt-0.5" />
            <span>
              Aplicar descrição, categoria, valor, competência, forma de pagamento, conta/cartão, fatura, observação, tags e “sem efeito” também às próximas parcelas
              <span className="block text-xs text-muted-foreground">
                Datas e status de pagamento não mudam; a competência mantém a mesma distância da data.
              </span>
            </span>
          </label>
        )}
      </div>

      <SheetFooter>
        <Button type="submit" disabled={pendente}>
          Salvar
        </Button>
        {editando && (
          <Button
            type="button"
            variant="outline"
            disabled={pendente || adicionandoCaixa}
            title="Lança no fluxo de caixa com a data, descrição e valor salvos"
            onClick={() => adicionarAoCaixa([inicial.id!])}
          >
            {adicionandoCaixa ? <Loader2 className="animate-spin" /> : <Landmark />}
            Adicionar ao fluxo de caixa
          </Button>
        )}
        {editando && (
          <Button type="button" variant="destructive" disabled={pendente} onClick={() => excluir("este")}>
            {daSerie ? "Excluir só esta parcela" : "Excluir"}
          </Button>
        )}
        {daSerie && (
          <Button type="button" variant="outline" disabled={pendente} onClick={() => excluir("proximos")}>
            Excluir esta e as próximas
          </Button>
        )}
      </SheetFooter>
    </form>
  );
}
