"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import {
  Banknote,
  Check,
  ChevronLeft,
  ChevronRight,
  CreditCard,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import { lancarAssinaturas } from "@/lib/assinaturas/actions";
import type { Assinatura, MesLancado } from "@financas/core/assinaturas/tipos";
import type { OpcaoCategoria } from "@financas/core/categorias/tipos";
import type { FormaPagamento } from "@financas/core/db/schema";
import { formatarBRL } from "@financas/core/format";
import {
  FORMAS_PAGAMENTO_ROTULO,
  OPCOES_FORMA_PAGAMENTO,
} from "@financas/core/lancamentos/tipos";
import { urlLancamentos } from "@financas/core/lancamentos/url";
import { MESES } from "@financas/core/planejamento/tipos";
import { cn } from "@/lib/utils";

const normalizar = (t: string) =>
  t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const chaveMes = (ano: number, mes: number) =>
  `${ano}-${String(mes).padStart(2, "0")}`;

export function LancarSheet({
  aberto,
  onClose,
  ...props
}: {
  aberto: boolean;
  onClose: () => void;
  assinaturas: Assinatura[];
  categorias: OpcaoCategoria[];
  lancados: MesLancado[];
  /** "YYYY-MM-DD" */
  hoje: string;
}) {
  return (
    <Sheet open={aberto} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="overflow-y-auto">
        {aberto && <Formulario {...props} onClose={onClose} />}
      </SheetContent>
    </Sheet>
  );
}

function Formulario({
  assinaturas,
  categorias,
  lancados,
  hoje,
  onClose,
}: {
  assinaturas: Assinatura[];
  categorias: OpcaoCategoria[];
  lancados: MesLancado[];
  hoje: string;
  onClose: () => void;
}) {
  const router = useRouter();
  const [anoHoje, mesHoje] = hoje.split("-").map(Number);
  const restantes = (a: number) =>
    a < anoHoje
      ? []
      : Array.from({ length: 12 }, (_, i) => i + 1).filter(
          (m) => a > anoHoje || m >= mesHoje,
        );

  const [ids, setIds] = useState(() => new Set(assinaturas.map((a) => a.id)));
  const [ano, setAno] = useState(anoHoje);
  const jaLancado = useMemo(
    () => new Set(lancados.map((l) => `${l.assinaturaId}:${l.competencia}`)),
    [lancados],
  );
  // Sugestão: meses restantes do ano que ainda faltam lançar para alguma das
  // assinaturas escolhidas.
  const sugeridos = (a: number, escolhidos: Set<number>) =>
    new Set(
      restantes(a).filter((m) =>
        [...escolhidos].some((id) => !jaLancado.has(`${id}:${chaveMes(a, m)}`)),
      ),
    );
  const [meses, setMeses] = useState(() =>
    sugeridos(anoHoje, new Set(assinaturas.map((a) => a.id))),
  );
  // Sugere uma categoria de despesa chamada "Assinatura(s)", se houver.
  const [categoriaId, setCategoriaId] = useState(() =>
    String(
      categorias.find((c) => normalizar(c.nome).includes("assinatura"))?.id ??
        "",
    ),
  );
  const [forma, setForma] = useState<FormaPagamento>("a_vista");
  const [pendente, startTransition] = useTransition();

  const itensCategoria = Object.fromEntries(
    categorias.map((c) => [String(c.id), c.nome]),
  );
  const escolhidas = assinaturas.filter((a) => ids.has(a.id));
  const mesesOrdenados = [...meses].sort((a, b) => a - b);
  // Com cartão da cobrança, sempre entram como cartão.
  const comCartao = escolhidas.filter((a) => a.cartao).length;

  // O que será criado: pares assinatura × mês ainda não lançados.
  const novos = escolhidas.flatMap((a) =>
    mesesOrdenados
      .filter((m) => !jaLancado.has(`${a.id}:${chaveMes(ano, m)}`))
      .map(() => a.valor),
  );
  const ignorados = escolhidas.length * meses.size - novos.length;
  const total = novos.reduce((s, v) => s + v, 0);

  /** Situação do mês para as assinaturas escolhidas. */
  const situacaoMes = (m: number) => {
    if (!escolhidas.length) return "nenhum";
    const n = escolhidas.filter((a) =>
      jaLancado.has(`${a.id}:${chaveMes(ano, m)}`),
    ).length;
    return n === 0 ? "nenhum" : n === escolhidas.length ? "todos" : "alguns";
  };

  const todas =
    ids.size === assinaturas.length
      ? true
      : ids.size === 0
        ? false
        : "indeterminado";

  function alternarId(id: number) {
    setIds((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }
  function alternarMes(m: number) {
    setMeses((s) => {
      const n = new Set(s);
      if (n.has(m)) n.delete(m);
      else n.add(m);
      return n;
    });
  }
  function trocarAno(a: number) {
    setAno(a);
    setMeses(sugeridos(a, ids));
  }

  function lancar(ev: React.FormEvent) {
    ev.preventDefault();
    if (!ids.size) return void toast.error("Escolha ao menos uma assinatura");
    if (!meses.size) return void toast.error("Escolha ao menos um mês");
    if (!categoriaId) return void toast.error("Escolha a categoria");
    startTransition(async () => {
      const r = await lancarAssinaturas({
        ids: [...ids],
        ano,
        meses: mesesOrdenados,
        categoriaId: Number(categoriaId),
        formaPagamento: forma,
      });
      if (!r.ok) return void toast.error(r.erro);
      const { criados, ignorados } = r.dados;
      const url = urlLancamentos(
        [chaveMes(ano, mesesOrdenados[0])],
        "competencia",
      );
      toast.success(
        criados === 1
          ? "1 lançamento criado"
          : `${criados} lançamentos criados`,
        {
          description: ignorados
            ? `${ignorados} já ${ignorados === 1 ? "estava lançado" : "estavam lançados"} e ${ignorados === 1 ? "foi ignorado" : "foram ignorados"}.`
            : undefined,
          action: criados
            ? { label: "Ver", onClick: () => router.push(url) }
            : undefined,
        },
      );
      onClose();
    });
  }

  return (
    <form onSubmit={lancar} className="flex min-h-full flex-col">
      <SheetHeader>
        <SheetTitle>Lançar nos lançamentos</SheetTitle>
        <SheetDescription>
          Cria uma despesa por assinatura e mês, na data do vencimento, como não
          paga. Meses já lançados são ignorados.
        </SheetDescription>
      </SheetHeader>
      <div className="flex flex-col gap-5 px-4">
        <fieldset className="grid gap-2">
          <legend className="sr-only">Assinaturas</legend>
          <label className="flex items-center gap-2 text-sm font-medium">
            <Checkbox
              checked={todas === true}
              indeterminate={todas === "indeterminado"}
              onCheckedChange={(c) =>
                setIds(new Set(c ? assinaturas.map((a) => a.id) : []))
              }
            />
            Assinaturas ({ids.size} de {assinaturas.length})
          </label>
          <ul className="grid gap-1 rounded-lg border p-2">
            {assinaturas.map((a) => (
              <li key={a.id}>
                <label className="flex cursor-pointer items-center gap-2 rounded-md px-1 py-1 text-sm hover:bg-muted">
                  <Checkbox
                    checked={ids.has(a.id)}
                    onCheckedChange={() => alternarId(a.id)}
                  />
                  <span className="min-w-0 flex-1 truncate" title={a.descricao}>
                    {a.descricao}
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                    dia {a.diaVencimento} · {formatarBRL(a.valor)}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </fieldset>

        <fieldset className="grid gap-2">
          <div className="flex items-center justify-between gap-2">
            <legend className="text-sm font-medium">Meses</legend>
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Ano anterior"
                onClick={() => trocarAno(ano - 1)}
              >
                <ChevronLeft />
              </Button>
              <span className="w-12 text-center text-sm font-medium tabular-nums">
                {ano}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Próximo ano"
                onClick={() => trocarAno(ano + 1)}
              >
                <ChevronRight />
              </Button>
            </div>
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {MESES.map((nome, i) => {
              const m = i + 1;
              const marcado = meses.has(m);
              const situacao = situacaoMes(m);
              return (
                <button
                  key={m}
                  type="button"
                  aria-pressed={marcado}
                  title={
                    situacao === "todos"
                      ? "Já lançado"
                      : situacao === "alguns"
                        ? "Já lançado para parte das assinaturas"
                        : undefined
                  }
                  onClick={() => alternarMes(m)}
                  className={cn(
                    "relative flex h-9 items-center justify-center gap-1 rounded-md border text-sm transition-colors outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50",
                    marcado &&
                      "border-primary bg-primary text-primary-foreground hover:bg-primary/90",
                  )}
                >
                  {nome}
                  {situacao !== "nenhum" && (
                    <Check
                      className={cn(
                        "size-3.5",
                        situacao === "alguns" && "opacity-50",
                      )}
                      aria-label={
                        situacao === "todos" ? "já lançado" : "lançado em parte"
                      }
                    />
                  )}
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
            {(
              [
                ["Restantes do ano", restantes(ano)],
                ["Todos", Array.from({ length: 12 }, (_, i) => i + 1)],
                ["Nenhum", []],
              ] as const
            ).map(([rotulo, lista]) => (
              <button
                key={rotulo}
                type="button"
                className="text-primary underline-offset-4 hover:underline disabled:opacity-40 disabled:hover:no-underline"
                disabled={rotulo === "Restantes do ano" && !lista.length}
                onClick={() => setMeses(new Set(lista))}
              >
                {rotulo}
              </button>
            ))}
            <span className="ml-auto text-muted-foreground">
              <Check className="inline size-3" /> já lançado
            </span>
          </div>
        </fieldset>

        <div className="grid gap-2">
          <Label>Categoria</Label>
          <Select
            items={itensCategoria}
            value={categoriaId || null}
            onValueChange={(v) => setCategoriaId(String(v ?? ""))}
          >
            <SelectTrigger className="w-full" aria-label="Categoria">
              <SelectValue
                placeholder={
                  categorias.length
                    ? "Escolha…"
                    : "Cadastre uma categoria de despesa primeiro"
                }
              />
            </SelectTrigger>
            <SelectContent>
              {categorias.map((c) => (
                <SelectItem key={c.id} value={String(c.id)}>
                  {c.nome}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="grid gap-2">
          <Label id="lancar-forma">
            Forma de pagamento
            {comCartao > 0 && escolhidas.length > comCartao && " (sem cartão)"}
          </Label>
          <div
            className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1"
            role="radiogroup"
            aria-labelledby="lancar-forma"
          >
            {OPCOES_FORMA_PAGAMENTO.map((f) => (
              <button
                key={f}
                type="button"
                role="radio"
                aria-checked={forma === f}
                onClick={() => setForma(f)}
                className={cn(
                  "flex items-center justify-center gap-1.5 rounded-md py-1.5 text-sm font-medium text-muted-foreground transition-colors",
                  forma === f && "bg-background text-foreground shadow-sm",
                )}
              >
                {f === "cartao" ? (
                  <CreditCard className="size-4" />
                ) : (
                  <Banknote className="size-4" />
                )}
                {FORMAS_PAGAMENTO_ROTULO[f]}
              </button>
            ))}
          </div>
        </div>

        {comCartao > 0 && (
          <p className="-mt-3 text-xs text-muted-foreground">
            {comCartao === escolhidas.length
              ? "Todas as escolhidas têm cartão da cobrança: entram como cartão."
              : `${comCartao} com cartão da cobrança ${comCartao === 1 ? "entra" : "entram"} como cartão; a forma acima vale para as demais.`}
          </p>
        )}
        <p
          className="rounded-xl bg-muted/60 p-3 text-xs text-muted-foreground"
          aria-live="polite"
        >
          {novos.length
            ? `Serão criados ${novos.length} ${novos.length === 1 ? "lançamento" : "lançamentos"}, total de ${formatarBRL(total)}.`
            : "Nenhum lançamento novo a criar."}
          {ignorados > 0 &&
            ` ${ignorados} já ${ignorados === 1 ? "lançado será ignorado" : "lançados serão ignorados"}.`}
        </p>
      </div>
      <SheetFooter>
        <Button
          type="submit"
          disabled={pendente || !novos.length || !categoriaId}
        >
          {novos.length
            ? `Lançar ${novos.length} ${novos.length === 1 ? "lançamento" : "lançamentos"}`
            : "Lançar"}
        </Button>
      </SheetFooter>
    </form>
  );
}
