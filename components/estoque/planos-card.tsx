"use client";

import { useTransition } from "react";
import { ListChecks, Pencil, ShoppingCart, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { formatarData } from "@/lib/datas";
import { excluirPlano } from "@/lib/estoque/actions";
import {
  formatarQuantidade,
  type PlanoEstoque,
  type ProdutoEstoque,
} from "@/lib/estoque/tipos";

/** Lista das compras planejadas, com editar, excluir e transformar em compra. */
export function PlanosCard({
  planos,
  produtos,
  onVer,
  onEditar,
  onComprar,
}: {
  planos: PlanoEstoque[];
  produtos: ProdutoEstoque[];
  onVer: (plano: PlanoEstoque) => void;
  onEditar: (plano: PlanoEstoque) => void;
  onComprar: (plano: PlanoEstoque) => void;
}) {
  const [pendente, startTransition] = useTransition();
  const porId = new Map(produtos.map((p) => [p.id, p]));

  function excluir(plano: PlanoEstoque) {
    const aviso = plano.compradoEm
      ? `Excluir o planejamento "${plano.nome}"? A compra já registrada continua no estoque.`
      : `Excluir o planejamento "${plano.nome}"?`;
    if (!confirm(aviso)) return;
    startTransition(async () => {
      const r = await excluirPlano(plano.id);
      if (!r.ok) return void toast.error(r.erro);
      toast.success("Planejamento excluído");
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Compras planejadas</CardTitle>
        <CardDescription>
          Listas do que pretende comprar. Ao comprar, confira as quantidades e
          elas entram no estoque.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="divide-y text-sm">
          {planos.map((plano) => {
            const itens = plano.itens.flatMap((i) => {
              const p = porId.get(i.produtoId);
              return p
                ? [`${p.nome} ${formatarQuantidade(i.quantidade, p.unidade)}`]
                : [];
            });
            const aberto = !plano.compradoEm;
            const pegos = plano.itens.filter((i) => i.pego).length;
            return (
              <li
                key={plano.id}
                className="flex flex-wrap items-start gap-x-3 gap-y-2 py-3"
              >
                <div className="min-w-0 flex-1 basis-60">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      className="font-medium underline-offset-2 hover:underline"
                      onClick={() => onVer(plano)}
                    >
                      {plano.nome}
                    </button>
                    {aberto ? (
                      <Badge variant="outline">Planejada</Badge>
                    ) : (
                      <Badge variant="secondary">
                        Comprada em {formatarData(plano.compradoEm!)}
                      </Badge>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {itens.length} {itens.length === 1 ? "item" : "itens"}
                    {aberto &&
                      pegos > 0 &&
                      ` (${pegos} ${pegos === 1 ? "pego" : "pegos"})`}
                    : {itens.join(" · ")}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => onVer(plano)}
                  >
                    <ListChecks data-icon="inline-start" />
                    Ver lista
                  </Button>
                  {aberto && (
                    <>
                      <Button
                        size="sm"
                        onClick={() => onComprar(plano)}
                        disabled={pendente}
                      >
                        <ShoppingCart data-icon="inline-start" />
                        Comprar
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Editar ${plano.nome}`}
                        onClick={() => onEditar(plano)}
                        disabled={pendente}
                      >
                        <Pencil />
                      </Button>
                    </>
                  )}
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Excluir ${plano.nome}`}
                    onClick={() => excluir(plano)}
                    disabled={pendente}
                  >
                    <Trash2 />
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}
