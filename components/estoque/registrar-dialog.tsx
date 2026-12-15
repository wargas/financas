"use client";

import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { registrarMovimentos } from "@/lib/estoque/actions";
import {
  formatarQuantidade,
  lerQuantidade,
  type ProdutoEstoque,
  type TipoMovimentoEstoque,
} from "@/lib/estoque/tipos";
import { cn } from "@/lib/utils";

const TEXTOS = {
  compra: {
    titulo: "Registrar compra",
    descricao:
      "Informe o que comprou de cada produto. O que ficar em branco não muda.",
    rotulo: "Comprado",
    sucesso: (n: number) =>
      `Compra registrada (${n} ${n === 1 ? "produto" : "produtos"})`,
  },
  apuracao: {
    titulo: "Apurar saldo",
    descricao:
      "Conte o que tem em casa de cada produto. A diferença para o saldo anterior é o consumo. O que ficar em branco não é apurado.",
    rotulo: "Tem agora",
    sucesso: (n: number) =>
      `Saldo apurado (${n} ${n === 1 ? "produto" : "produtos"})`,
  },
} as const;

export function RegistrarDialog({
  tipo,
  produtos,
  hoje,
  onClose,
}: {
  /** `null` = fechado. */
  tipo: TipoMovimentoEstoque | null;
  produtos: ProdutoEstoque[];
  hoje: string;
  onClose: () => void;
}) {
  // Abre já na primeira quantidade (e não na data, que no celular abre o calendário).
  const primeiro = useRef<HTMLInputElement>(null);
  return (
    <Dialog open={tipo !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        className="flex max-h-[90svh] flex-col sm:max-w-lg"
        initialFocus={primeiro}
      >
        {tipo && (
          <Formulario
            key={tipo}
            tipo={tipo}
            produtos={produtos}
            hoje={hoje}
            onClose={onClose}
            primeiroRef={primeiro}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function Formulario({
  tipo,
  produtos,
  hoje,
  onClose,
  primeiroRef,
}: {
  tipo: TipoMovimentoEstoque;
  produtos: ProdutoEstoque[];
  hoje: string;
  onClose: () => void;
  primeiroRef: React.Ref<HTMLInputElement>;
}) {
  const textos = TEXTOS[tipo];
  const [data, setData] = useState(hoje);
  const [valores, setValores] = useState<Record<number, string>>({});
  const [pendente, startTransition] = useTransition();

  const lidos = produtos.map((p) => ({
    p,
    texto: valores[p.id] ?? "",
    q: lerQuantidade(valores[p.id] ?? ""),
  }));
  const invalidos = lidos.filter(
    (l) => l.texto.trim() && (l.q === null || (tipo === "compra" && l.q <= 0)),
  );
  const itens = lidos.flatMap((l) =>
    l.q !== null && !(tipo === "compra" && l.q <= 0) ? [l] : [],
  );

  function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (invalidos.length)
      return void toast.error(`Quantidade inválida em ${invalidos[0].p.nome}`);
    if (!itens.length)
      return void toast.error("Preencha a quantidade de pelo menos um produto");
    startTransition(async () => {
      const r = await registrarMovimentos({
        tipo,
        data,
        itens: itens.map((i) => ({ produtoId: i.p.id, quantidade: i.q! })),
      });
      if (!r.ok) return void toast.error(r.erro);
      toast.success(textos.sucesso(r.dados.quantos));
      onClose();
    });
  }

  return (
    <form onSubmit={salvar} className="flex min-h-0 flex-col gap-4">
      <DialogHeader>
        <DialogTitle>{textos.titulo}</DialogTitle>
        <DialogDescription>{textos.descricao}</DialogDescription>
      </DialogHeader>
      <div className="grid gap-2">
        <Label htmlFor="estoque-data">Data</Label>
        <Input
          id="estoque-data"
          type="date"
          value={data}
          max={hoje}
          required
          onChange={(e) => setData(e.target.value)}
          className="w-44"
        />
      </div>
      <ul className="-mx-1 flex min-h-0 flex-col divide-y overflow-y-auto px-1">
        {lidos.map(({ p, texto, q }, i) => {
          const invalido = invalidos.some((i) => i.p.id === p.id);
          // Prévia do efeito: novo saldo (compra) ou consumo desde a última apuração.
          const previa =
            q === null || invalido
              ? null
              : tipo === "compra"
                ? `fica ${formatarQuantidade(p.saldo + q, p.unidade)}`
                : p.saldo - q >= 0
                  ? `consumo ${formatarQuantidade(p.saldo - q, p.unidade)}`
                  : `${formatarQuantidade(q - p.saldo, p.unidade)} a mais que o saldo`;
          return (
            <li key={p.id} className="flex items-center gap-3 py-2">
              <div className="min-w-0 flex-1">
                <label
                  htmlFor={`qtd-${p.id}`}
                  className="block truncate text-sm font-medium"
                >
                  {p.nome}
                </label>
                <p className="text-xs text-muted-foreground">
                  Saldo {formatarQuantidade(p.saldo, p.unidade)}
                  {previa && (
                    <span className="text-foreground"> · {previa}</span>
                  )}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <Input
                  id={`qtd-${p.id}`}
                  ref={i === 0 ? primeiroRef : undefined}
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder={
                    tipo === "apuracao" ? formatarQuantidade(p.saldo) : "0"
                  }
                  aria-label={`${textos.rotulo}: ${p.nome}`}
                  aria-invalid={invalido || undefined}
                  value={texto}
                  onChange={(e) =>
                    setValores((v) => ({ ...v, [p.id]: e.target.value }))
                  }
                  className={cn(
                    "w-24 text-right tabular-nums",
                    invalido && "border-destructive",
                  )}
                />
                <span className="w-8 text-xs text-muted-foreground">
                  {p.unidade}
                </span>
              </div>
            </li>
          );
        })}
      </ul>
      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          onClick={onClose}
          disabled={pendente}
        >
          Cancelar
        </Button>
        <Button type="submit" disabled={pendente || !itens.length}>
          {tipo === "compra" ? "Registrar" : "Apurar"}
          {itens.length > 0 && ` (${itens.length})`}
        </Button>
      </DialogFooter>
    </form>
  );
}
