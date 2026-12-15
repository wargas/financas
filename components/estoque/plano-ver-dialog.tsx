"use client";

import { useOptimistic, useTransition } from "react";
import { ShoppingCart } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { Switch } from "@/components/ui/switch";
import { formatarData } from "@/lib/datas";
import { marcarItemPego } from "@/lib/estoque/actions";
import {
  formatarQuantidade,
  type PlanoEstoque,
  type ProdutoEstoque,
} from "@/lib/estoque/tipos";
import { cn } from "@/lib/utils";

/** Lista de compras para usar no mercado: só os itens do plano, com "já peguei". */
export function PlanoVerDialog({
  plano,
  produtos,
  onClose,
  onComprar,
}: {
  /** `null` = fechado. */
  plano: PlanoEstoque | null;
  produtos: ProdutoEstoque[];
  onClose: () => void;
  onComprar: (plano: PlanoEstoque) => void;
}) {
  return (
    <Dialog open={plano !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex max-h-[90svh] flex-col sm:max-w-md">
        {plano && (
          <Conteudo
            key={plano.id}
            plano={plano}
            produtos={produtos}
            onClose={onClose}
            onComprar={onComprar}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function Conteudo({
  plano,
  produtos,
  onClose,
  onComprar,
}: {
  plano: PlanoEstoque;
  produtos: ProdutoEstoque[];
  onClose: () => void;
  onComprar: (plano: PlanoEstoque) => void;
}) {
  const [, startTransition] = useTransition();
  // A marcação aparece na hora; o servidor confirma em seguida.
  const [pegos, marcarNaTela] = useOptimistic(
    new Map(plano.itens.map((i) => [i.produtoId, i.pego])),
    (atual, { produtoId, pego }: { produtoId: number; pego: boolean }) =>
      new Map(atual).set(produtoId, pego),
  );
  const aberto = !plano.compradoEm;

  // Na ordem dos produtos (alfabética), sem reordenar ao marcar.
  const quantidades = new Map(
    plano.itens.map((i) => [i.produtoId, i.quantidade]),
  );
  const itens = produtos.filter((p) => quantidades.has(p.id));
  const marcados = itens.filter((p) => pegos.get(p.id)).length;

  function alternar(produtoId: number, pego: boolean) {
    startTransition(async () => {
      marcarNaTela({ produtoId, pego });
      const r = await marcarItemPego({ planoId: plano.id, produtoId, pego });
      if (!r.ok) toast.error(r.erro);
    });
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex flex-wrap items-center gap-2 pr-8">
          {plano.nome}
          {!aberto && (
            <Badge variant="secondary">
              Comprada em {formatarData(plano.compradoEm!)}
            </Badge>
          )}
        </DialogTitle>
        <DialogDescription>
          {marcados} de {itens.length}{" "}
          {itens.length === 1 ? "item pego" : "itens pegos"}
        </DialogDescription>
        <Progress
          value={itens.length ? (marcados / itens.length) * 100 : 0}
          aria-label="Itens pegos"
        />
      </DialogHeader>
      <ul className="-mx-1 flex min-h-0 flex-col divide-y overflow-y-auto px-1">
        {itens.map((p) => {
          const pego = pegos.get(p.id) ?? false;
          return (
            <li key={p.id}>
              <label
                className={cn(
                  "flex items-center gap-3 py-3",
                  aberto ? "cursor-pointer" : "cursor-default",
                )}
              >
                <Switch
                  checked={pego}
                  disabled={!aberto}
                  onCheckedChange={(v) => alternar(p.id, v)}
                  aria-label={`Peguei ${p.nome}`}
                />
                <span
                  className={cn(
                    "min-w-0 flex-1 truncate font-medium",
                    pego && "text-muted-foreground line-through",
                  )}
                >
                  {p.nome}
                </span>
                <span
                  className={cn(
                    "tabular-nums",
                    pego && "text-muted-foreground line-through",
                  )}
                >
                  {formatarQuantidade(quantidades.get(p.id)!, p.unidade)}
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Fechar
        </Button>
        {aberto && (
          <Button type="button" onClick={() => onComprar(plano)}>
            <ShoppingCart data-icon="inline-start" />
            {marcados > 0 && marcados < itens.length
              ? marcados === 1
                ? "Comprar o item pego"
                : `Comprar os ${marcados} pegos`
              : "Comprar"}
          </Button>
        )}
      </DialogFooter>
    </>
  );
}
