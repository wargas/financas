"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Loader2,
} from "lucide-react";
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
import {
  alterarMovimentosEmLote,
  excluirMovimento,
  salvarMovimento,
  salvarTransferencia,
} from "@/lib/caixa/actions";
import type {
  AlteracaoMovimentosLote,
  ContaCaixa,
  TipoMovimento,
} from "@financas/core/caixa/tipos";
import {
  chaveMes,
  competenciaDe,
  deslocamentoCompetencia,
  deslocarMes,
  formatarCompetencia,
  hojeISO,
  lerMes,
} from "@financas/core/datas";
import { formatarBRL } from "@financas/core/format";
import { COR_TEXTO_DESPESA, COR_TEXTO_RECEITA } from "@/lib/cores";
import { cn } from "@/lib/utils";

// Cores de identidade (como receitas e despesas): entrada azul, saída laranja.
export const corEntrada = COR_TEXTO_RECEITA;
export const corSaida = COR_TEXTO_DESPESA;

export type RascunhoMovimento = {
  id?: number;
  /** Transferência existente (as duas pernas mudam juntas). */
  transferenciaId?: string;
  tipo: TipoMovimento | "transferencia";
  data: string;
  descricao: string;
  valor: number | null;
  /** YYYY-MM; sem ela, o mês da data. */
  competencia?: string;
  /** Sem ele (nova), pago se a data já passou ou é hoje. */
  pago?: boolean;
  /** Conta da movimentação; na transferência, a de saída. */
  contaId: string;
  /** Na transferência, a conta de entrada. */
  contaDestino?: string;
};

/** Seletor de conta do Despezzas. */
function SeletorConta({
  id,
  rotulo,
  contas,
  valor,
  onChange,
  placeholder = "Escolha a conta",
  extra,
}: {
  id: string;
  rotulo: string;
  contas: ContaCaixa[];
  valor: string;
  onChange: (v: string) => void;
  placeholder?: string;
  /** Opções antes das contas (ex.: "Manter"). */
  extra?: Record<string, string>;
}) {
  const itens = {
    ...extra,
    ...Object.fromEntries(
      contas.map((c) => [
        c.id,
        c.banco && c.banco !== c.nome ? `${c.nome} · ${c.banco}` : c.nome,
      ]),
    ),
    // A conta atual que não está mais no Despezzas continua escolhível.
    ...(valor &&
      !extra?.[valor] &&
      !contas.some((c) => c.id === valor) && { [valor]: "Conta removida" }),
  };
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{rotulo}</Label>
      <Select
        items={itens}
        value={valor || null}
        onValueChange={(v) => onChange(v ?? "")}
      >
        <SelectTrigger id={id} className="w-full" aria-label={rotulo}>
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          {Object.entries(itens).map(([v, nome]) => (
            <SelectItem key={v} value={v}>
              {nome}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/** Opções de competência na edição em lote. */
const COMPETENCIA_LOTE: Record<string, string> = {
  manter: "Manter",
  "rel:0": "Mês da data de cada uma",
  "rel:-1": "Mês anterior à data",
  "rel:1": "Mês seguinte à data",
  fixo: "Um mês específico…",
};

const RELATIVO: Record<number, string> = {
  [-1]: "mês anterior",
  0: "mês da data",
  1: "mês seguinte",
};
const rotuloDeslocamento = (n: number) =>
  RELATIVO[n] ?? (n > 0 ? `${n} meses depois` : `${-n} meses antes`);

/** Drawer para registrar ou editar uma movimentação do caixa (null = fechado). */
export function MovimentoSheet({
  movimento,
  contas,
  onClose,
}: {
  movimento: RascunhoMovimento | null;
  contas: ContaCaixa[];
  onClose: () => void;
}) {
  return (
    <Sheet open={movimento !== null} onOpenChange={(o) => !o && onClose()}>
      <SheetContent
        side="right"
        className="overflow-y-auto max-sm:data-[side=right]:w-full"
      >
        {movimento && (
          <Formulario
            key={movimento.id ?? movimento.transferenciaId ?? "novo"}
            inicial={movimento}
            contas={contas}
            onClose={onClose}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}

function Formulario({
  inicial,
  contas,
  onClose,
}: {
  inicial: RascunhoMovimento;
  contas: ContaCaixa[];
  onClose: () => void;
}) {
  const [form, setForm] = useState(inicial);
  const [pendente, startTransition] = useTransition();
  const descricaoRef = useRef<HTMLInputElement>(null);
  const editando =
    inicial.id !== undefined || inicial.transferenciaId !== undefined;
  const transferencia = form.tipo === "transferencia";
  // Uma movimentação existente não vira transferência (nem o contrário).
  const tipos = (
    [
      ["entrada", "Entrada", ArrowDownLeft],
      ["saida", "Saída", ArrowUpRight],
      ["transferencia", "Transferir", ArrowLeftRight],
    ] as const
  ).filter(
    ([t]) =>
      !editando || (t === "transferencia") === (inicial.tipo === "transferencia"),
  );
  // Competência guardada como distância da data: acompanha a data se ela mudar.
  const [deslocamento, setDeslocamento] = useState(() =>
    inicial.competencia
      ? deslocamentoCompetencia(inicial.data, inicial.competencia)
      : 0,
  );
  const dataValida = /^\d{4}-\d{2}-\d{2}$/.test(form.data);
  // Sem escolha, uma nova é paga se a data já chegou.
  const pago = form.pago ?? (dataValida && form.data <= hojeISO());
  const itensCompetencia = useMemo(() => {
    const ns = new Set([-2, -1, 0, 1, 2, deslocamento]);
    return Object.fromEntries(
      [...ns]
        .sort((a, b) => a - b)
        .map((n) => [
          String(n),
          dataValida
            ? `${formatarCompetencia(competenciaDe(form.data, n))} · ${rotuloDeslocamento(n)}`
            : rotuloDeslocamento(n),
        ]),
    );
  }, [form.data, dataValida, deslocamento]);

  function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (!transferencia && !form.descricao.trim())
      return void toast.error("Informe a descrição");
    if (!form.valor) return void toast.error("Informe o valor");
    if (!form.contaId)
      return void toast.error(
        transferencia ? "Escolha a conta de saída" : "Escolha a conta",
      );
    if (transferencia && !form.contaDestino)
      return void toast.error("Escolha a conta de entrada");
    if (transferencia && form.contaDestino === form.contaId)
      return void toast.error("Escolha contas diferentes");
    startTransition(async () => {
      const competencia = competenciaDe(form.data, deslocamento);
      const r =
        form.tipo === "transferencia"
          ? await salvarTransferencia({
              id: form.transferenciaId,
              data: form.data,
              descricao: form.descricao.trim() || undefined,
              valor: form.valor!,
              contaOrigem: form.contaId,
              contaDestino: form.contaDestino!,
              competencia,
              pago,
            })
          : await salvarMovimento({
              id: form.id,
              tipo: form.tipo,
              data: form.data,
              descricao: form.descricao,
              valor: form.valor!,
              contaId: form.contaId,
              competencia,
              pago,
            });
      if (!r.ok) return void toast.error(r.erro);
      if (editando) {
        toast.success(
          transferencia ? "Transferência atualizada" : "Movimentação atualizada",
        );
        return onClose();
      }
      toast.success(
        transferencia
          ? "Transferência registrada"
          : form.tipo === "entrada"
            ? "Entrada registrada"
            : "Saída registrada",
      );
      // Continua aberto, com o tipo e a data, para lançar a próxima em sequência.
      setForm((f) => ({ ...f, descricao: "", valor: null, pago: undefined }));
      descricaoRef.current?.focus();
    });
  }

  function excluir() {
    if (
      !confirm(
        inicial.transferenciaId
          ? `Excluir a transferência "${inicial.descricao}" (${formatarBRL(inicial.valor ?? 0)})? Saem as duas movimentações, a saída e a entrada.`
          : `Excluir "${inicial.descricao}" (${formatarBRL(inicial.valor ?? 0)})?`,
      )
    )
      return;
    startTransition(async () => {
      const r = await excluirMovimento(inicial.id!);
      if (!r.ok) return void toast.error(r.erro);
      toast.success("Movimentação excluída");
      onClose();
    });
  }

  return (
    <form onSubmit={salvar} className="flex min-h-full flex-col">
      <SheetHeader>
        <SheetTitle>
          {transferencia
            ? editando
              ? "Editar transferência"
              : "Transferir entre contas"
            : editando
              ? "Editar movimentação"
              : "Nova movimentação"}
        </SheetTitle>
        <SheetDescription>
          {transferencia
            ? "Lança uma saída na conta de origem e uma entrada na de destino, com a mesma data e valor."
            : editando
              ? "Altere a entrada ou saída do caixa."
              : "Registre uma entrada ou saída do caixa. O drawer continua aberto para a próxima."}
        </SheetDescription>
      </SheetHeader>

      <div className="flex flex-col gap-4 px-4">
        <div
          className={cn(
            "grid gap-1 rounded-lg bg-muted p-1",
            tipos.length === 3 ? "grid-cols-3" : "grid-cols-2",
            tipos.length === 1 && "hidden",
          )}
          role="radiogroup"
          aria-label="Tipo"
        >
          {tipos.map(([t, nome, Icone]) => (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={form.tipo === t}
              onClick={() =>
                setForm((f) => ({
                  ...f,
                  tipo: t,
                  // Ao virar transferência, sugere outra conta para a entrada.
                  ...(t === "transferencia" &&
                    !f.contaDestino && {
                      contaDestino:
                        contas.find((c) => c.id !== f.contaId)?.id ?? "",
                    }),
                }))
              }
              className={cn(
                "flex items-center justify-center gap-1 rounded-md py-1.5 text-sm font-medium text-muted-foreground transition-colors",
                form.tipo === t && "bg-background text-foreground shadow-sm",
                form.tipo === t &&
                  t !== "transferencia" &&
                  (t === "entrada" ? corEntrada : corSaida),
              )}
            >
              <Icone className="size-4" /> {nome}
            </button>
          ))}
        </div>

        {transferencia ? (
          <div className="grid gap-3">
            <SeletorConta
              id="m-conta"
              rotulo="Conta de saída"
              contas={contas}
              valor={form.contaId}
              onChange={(contaId) => setForm((f) => ({ ...f, contaId }))}
            />
            <SeletorConta
              id="m-conta-destino"
              rotulo="Conta de entrada"
              contas={contas.filter((c) => c.id !== form.contaId)}
              valor={form.contaDestino ?? ""}
              onChange={(contaDestino) =>
                setForm((f) => ({ ...f, contaDestino }))
              }
            />
          </div>
        ) : (
          <SeletorConta
            id="m-conta"
            rotulo="Conta"
            contas={contas}
            valor={form.contaId}
            onChange={(contaId) => setForm((f) => ({ ...f, contaId }))}
          />
        )}

        <div className="grid gap-2">
          <Label htmlFor="m-desc">
            Descrição
            {transferencia && (
              <span className="font-normal text-muted-foreground">
                (opcional)
              </span>
            )}
          </Label>
          <Input
            id="m-desc"
            ref={descricaoRef}
            autoFocus
            placeholder={
              transferencia
                ? "Transferência <saída> → <entrada>"
                : form.tipo === "entrada"
                  ? "Ex.: venda, pix recebido…"
                  : "Ex.: mercado, conta de luz…"
            }
            value={form.descricao}
            onChange={(e) =>
              setForm((f) => ({ ...f, descricao: e.target.value }))
            }
            maxLength={200}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-2">
            <Label htmlFor="m-data">Data</Label>
            <Input
              id="m-data"
              type="date"
              value={form.data}
              onChange={(e) => setForm((f) => ({ ...f, data: e.target.value }))}
              required
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="m-valor">Valor</Label>
            <InputMoeda
              id="m-valor"
              value={form.valor}
              onValueChange={(valor) => setForm((f) => ({ ...f, valor }))}
            />
          </div>
        </div>

        <div className="grid gap-2">
          <Label>Competência</Label>
          <Select
            items={itensCompetencia}
            value={String(deslocamento)}
            onValueChange={(v) => setDeslocamento(Number(v ?? 0))}
          >
            <SelectTrigger className="w-full" aria-label="Competência">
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
            Mês a que a movimentação se refere, para o filtro por competência.
            Ex.: aluguel de dezembro pago em janeiro → mês anterior.
          </span>
        </div>

        <Label className="flex items-center gap-2 font-normal">
          <Checkbox
            checked={pago}
            onCheckedChange={(v) => setForm((f) => ({ ...f, pago: v }))}
          />
          {transferencia
            ? "Já transferido"
            : form.tipo === "entrada"
              ? "Recebido"
              : "Pago"}
        </Label>
      </div>

      <SheetFooter>
        <Button type="submit" disabled={pendente}>
          {pendente && <Loader2 className="animate-spin" />}
          {editando ? "Salvar" : "Adicionar"}
        </Button>
        {editando && (
          <Button
            type="button"
            variant="destructive"
            disabled={pendente}
            onClick={excluir}
          >
            Excluir
          </Button>
        )}
      </SheetFooter>
    </form>
  );
}

/**
 * Drawer para editar várias movimentações de uma vez (null = fechado). Cada campo
 * começa em "manter": só o que for preenchido muda em todas.
 */
export function MovimentosLoteSheet({
  ids,
  contas,
  comTransferencias,
  onClose,
  onAplicado,
}: {
  ids: number[] | null;
  contas: ContaCaixa[];
  /** A seleção tem transferências (aí tipo e conta não mudam). */
  comTransferencias: boolean;
  onClose: () => void;
  onAplicado: () => void;
}) {
  return (
    <Sheet open={ids !== null} onOpenChange={(o) => !o && onClose()}>
      <SheetContent
        side="right"
        className="overflow-y-auto max-sm:data-[side=right]:w-full"
      >
        {ids && (
          <FormularioLote
            ids={ids}
            contas={contas}
            comTransferencias={comTransferencias}
            onClose={onClose}
            onAplicado={onAplicado}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}

const MANTER = "manter";

function FormularioLote({
  ids,
  contas,
  comTransferencias,
  onClose,
  onAplicado,
}: {
  ids: number[];
  contas: ContaCaixa[];
  comTransferencias: boolean;
  onClose: () => void;
  onAplicado: () => void;
}) {
  const [tipo, setTipo] = useState<TipoMovimento | null>(null);
  const [conta, setConta] = useState(MANTER);
  const [data, setData] = useState("");
  const [descricao, setDescricao] = useState("");
  const [valor, setValor] = useState<number | null>(null);
  const [competencia, setCompetencia] = useState<string>("manter");
  const [mesFixo, setMesFixo] = useState("");
  // Mês específico: de 12 meses atrás a 12 meses à frente.
  const mesesFixos = useMemo(() => {
    const atual = lerMes(hojeISO().slice(0, 7));
    return Object.fromEntries(
      Array.from({ length: 25 }, (_, i) => {
        const m = chaveMes(deslocarMes(atual, i - 12));
        return [m, formatarCompetencia(m)];
      }),
    );
  }, []);
  const [pendente, startTransition] = useTransition();
  const n = ids.length;
  const novaCompetencia: AlteracaoMovimentosLote["competencia"] =
    competencia === "fixo"
      ? mesFixo
        ? { mes: mesFixo }
        : undefined
      : competencia.startsWith("rel:")
        ? { meses: Number(competencia.slice(4)) }
        : undefined;
  const alteracao: AlteracaoMovimentosLote = {
    ...(tipo && { tipo }),
    ...(conta !== MANTER && { contaId: conta }),
    ...(data && { data }),
    ...(descricao.trim() && { descricao: descricao.trim() }),
    ...(valor && { valor }),
    ...(novaCompetencia && { competencia: novaCompetencia }),
  };
  const algo = Object.keys(alteracao).length > 0;

  function aplicar(e: React.FormEvent) {
    e.preventDefault();
    if (!algo) return void toast.error("Preencha o que quer alterar");
    startTransition(async () => {
      const r = await alterarMovimentosEmLote(ids, alteracao);
      if (!r.ok) return void toast.error(r.erro);
      const k = r.dados.alteradas;
      toast.success(
        k === 1 ? "1 movimentação alterada" : `${k} movimentações alteradas`,
      );
      onAplicado();
      onClose();
    });
  }

  return (
    <form onSubmit={aplicar} className="flex min-h-full flex-col">
      <SheetHeader>
        <SheetTitle>
          Editar {n === 1 ? "1 movimentação" : `${n} movimentações`}
        </SheetTitle>
        <SheetDescription>
          Só os campos preenchidos mudam; os vazios ficam como estão em cada
          movimentação.
        </SheetDescription>
      </SheetHeader>

      <div className="flex flex-col gap-4 px-4">
        {comTransferencias && (
          <p className="rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">
            A seleção tem transferências: nelas data, descrição, valor e
            competência mudam nas duas pernas; tipo e conta não mudam.
          </p>
        )}
        {!comTransferencias && (
          <SeletorConta
            id="lote-conta"
            rotulo="Conta"
            contas={contas}
            valor={conta}
            onChange={(v) => setConta(v || MANTER)}
            extra={{ [MANTER]: "Manter" }}
          />
        )}
        <div className={cn("grid gap-2", comTransferencias && "hidden")}>
          <Label id="lote-tipo">Tipo</Label>
          <div
            className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1"
            role="radiogroup"
            aria-labelledby="lote-tipo"
          >
            {(
              [
                [null, "Manter", null],
                ["entrada", "Entrada", ArrowDownLeft],
                ["saida", "Saída", ArrowUpRight],
              ] as const
            ).map(([t, nome, Icone]) => (
              <button
                key={nome}
                type="button"
                role="radio"
                aria-checked={tipo === t}
                onClick={() => setTipo(t)}
                className={cn(
                  "flex items-center justify-center gap-1 rounded-md py-1.5 text-sm font-medium text-muted-foreground transition-colors",
                  tipo === t && "bg-background text-foreground shadow-sm",
                  tipo === t && t && (t === "entrada" ? corEntrada : corSaida),
                )}
              >
                {Icone && <Icone className="size-4" />} {nome}
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-2">
          <Label htmlFor="lote-desc">Descrição</Label>
          <Input
            id="lote-desc"
            placeholder="Manter as descrições"
            value={descricao}
            onChange={(e) => setDescricao(e.target.value)}
            maxLength={200}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-2">
            <Label htmlFor="lote-data">Data</Label>
            <Input
              id="lote-data"
              type="date"
              value={data}
              onChange={(e) => setData(e.target.value)}
            />
            <span className="text-xs text-muted-foreground">
              {data ? (
                <button
                  type="button"
                  className="underline underline-offset-2"
                  onClick={() => setData("")}
                >
                  Manter as datas
                </button>
              ) : (
                "Vazio: mantém as datas"
              )}
            </span>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="lote-valor">Valor</Label>
            <InputMoeda
              id="lote-valor"
              value={valor}
              onValueChange={setValor}
              placeholder="Manter"
            />
            <span className="text-xs text-muted-foreground">
              Vazio: mantém os valores
            </span>
          </div>
        </div>

        <div className="grid gap-2">
          <Label>Competência</Label>
          <Select
            items={COMPETENCIA_LOTE}
            value={competencia}
            onValueChange={(v) => setCompetencia(v ?? "manter")}
          >
            <SelectTrigger className="w-full" aria-label="Competência">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(COMPETENCIA_LOTE).map(([v, rotulo]) => (
                <SelectItem key={v} value={v}>
                  {rotulo}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {competencia === "fixo" && (
            <Select
              items={mesesFixos}
              value={mesFixo || null}
              onValueChange={(v) => setMesFixo(v ?? "")}
            >
              <SelectTrigger className="w-full" aria-label="Mês de competência">
                <SelectValue placeholder="Escolha o mês" />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(mesesFixos).map(([v, rotulo]) => (
                  <SelectItem key={v} value={v}>
                    {rotulo}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <span className="text-xs text-muted-foreground">
            {competencia === "manter"
              ? "Mantém a de cada uma; se a data mudar, cada uma guarda a distância que tinha da data."
              : competencia === "fixo"
                ? "Todas ficam com o mesmo mês de competência."
                : "Calculada a partir da data de cada uma (ou da nova data, se mudar)."}
          </span>
        </div>
      </div>

      <SheetFooter>
        <Button type="submit" disabled={pendente || !algo}>
          {pendente && <Loader2 className="animate-spin" />}
          {n === 1 ? "Aplicar" : `Aplicar às ${n}`}
        </Button>
      </SheetFooter>
    </form>
  );
}
