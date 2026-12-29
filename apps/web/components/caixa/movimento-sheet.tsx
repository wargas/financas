"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { ArrowDownLeft, ArrowUpRight, Loader2 } from "lucide-react";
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
} from "@/lib/caixa/actions";
import type { AlteracaoMovimentosLote, TipoMovimento } from "@financas/core/caixa/tipos";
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
import { cn } from "@/lib/utils";

export const corEntrada = "text-emerald-700 dark:text-emerald-400";
export const corSaida = "text-red-600 dark:text-red-400";

export type RascunhoMovimento = {
  id?: number;
  tipo: TipoMovimento;
  data: string;
  descricao: string;
  valor: number | null;
  /** YYYY-MM; sem ela, o mês da data. */
  competencia?: string;
  /** Sem ele (nova), pago se a data já passou ou é hoje. */
  pago?: boolean;
};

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
  onClose,
}: {
  movimento: RascunhoMovimento | null;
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
            key={movimento.id ?? "novo"}
            inicial={movimento}
            onClose={onClose}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}

function Formulario({
  inicial,
  onClose,
}: {
  inicial: RascunhoMovimento;
  onClose: () => void;
}) {
  const [form, setForm] = useState(inicial);
  const [pendente, startTransition] = useTransition();
  const descricaoRef = useRef<HTMLInputElement>(null);
  const editando = inicial.id !== undefined;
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
    if (!form.descricao.trim()) return void toast.error("Informe a descrição");
    if (!form.valor) return void toast.error("Informe o valor");
    startTransition(async () => {
      const r = await salvarMovimento({
        ...form,
        pago,
        valor: form.valor!,
        competencia: competenciaDe(form.data, deslocamento),
      });
      if (!r.ok) return void toast.error(r.erro);
      if (editando) {
        toast.success("Movimentação atualizada");
        return onClose();
      }
      toast.success(
        form.tipo === "entrada" ? "Entrada registrada" : "Saída registrada",
      );
      // Continua aberto, com o tipo e a data, para lançar a próxima em sequência.
      setForm((f) => ({ ...f, descricao: "", valor: null, pago: undefined }));
      descricaoRef.current?.focus();
    });
  }

  function excluir() {
    if (
      !confirm(
        `Excluir "${inicial.descricao}" (${formatarBRL(inicial.valor ?? 0)})?`,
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
          {editando ? "Editar movimentação" : "Nova movimentação"}
        </SheetTitle>
        <SheetDescription>
          {editando
            ? "Altere a entrada ou saída do caixa."
            : "Registre uma entrada ou saída do caixa. O drawer continua aberto para a próxima."}
        </SheetDescription>
      </SheetHeader>

      <div className="flex flex-col gap-4 px-4">
        <div
          className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1"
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
                "flex items-center justify-center gap-1 rounded-md py-1.5 text-sm font-medium text-muted-foreground transition-colors",
                form.tipo === t && "bg-background shadow-sm",
                form.tipo === t && (t === "entrada" ? corEntrada : corSaida),
              )}
            >
              <Icone className="size-4" /> {nome}
            </button>
          ))}
        </div>

        <div className="grid gap-2">
          <Label htmlFor="m-desc">Descrição</Label>
          <Input
            id="m-desc"
            ref={descricaoRef}
            autoFocus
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
          {form.tipo === "entrada" ? "Recebido" : "Pago"}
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
  onClose,
  onAplicado,
}: {
  ids: number[] | null;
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
          <FormularioLote ids={ids} onClose={onClose} onAplicado={onAplicado} />
        )}
      </SheetContent>
    </Sheet>
  );
}

function FormularioLote({
  ids,
  onClose,
  onAplicado,
}: {
  ids: number[];
  onClose: () => void;
  onAplicado: () => void;
}) {
  const [tipo, setTipo] = useState<TipoMovimento | null>(null);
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
        <div className="grid gap-2">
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
