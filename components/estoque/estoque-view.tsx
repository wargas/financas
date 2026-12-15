"use client";

import { useState, useTransition } from "react";
import {
  ClipboardCheck,
  ListPlus,
  Package,
  Plus,
  ShoppingCart,
  Trash2,
} from "lucide-react";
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
import {
  criarProdutosSugeridos,
  excluirMovimento,
} from "@/lib/estoque/actions";
import {
  formatarQuantidade,
  type MovimentoEstoque,
  type Aba,
  type PlanoEstoque,
  type ProdutoEstoque,
} from "@/lib/estoque/tipos";
import { PlanoVerDialog } from "./plano-ver-dialog";
import { PlanosCard } from "./planos-card";
import { ProdutoSheet, type ProdutoEmEdicao } from "./produto-sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { RegistrarDialog, type Registro } from "./registrar-dialog";

/** Abaixo disso (em dias de consumo) o produto aparece como "acabando". */
const DIAS_ALERTA = 7;

export function EstoqueView({
  produtos,
  movimentos,
  planos,
  hoje,
  abaInicial,
}: {
  produtos: ProdutoEstoque[];
  movimentos: MovimentoEstoque[];
  planos: PlanoEstoque[];
  hoje: string;
  abaInicial: Aba;
}) {
  const [aba, setAba] = useState<Aba>(abaInicial);
  const abertos = planos.filter((p) => !p.compradoEm).length;

  // Guarda a aba na URL (sem navegar), para recarregar a página no mesmo lugar.
  function trocarAba(nova: Aba) {
    setAba(nova);
    const url = new URL(window.location.href);
    if (nova === "produtos") url.searchParams.delete("aba");
    else url.searchParams.set("aba", nova);
    window.history.replaceState(null, "", url);
  }

  const [produtoEmEdicao, setProdutoEmEdicao] = useState<ProdutoEmEdicao>();
  const [registro, setRegistro] = useState<Registro | null>(null);
  // Guarda só o id: o plano vem sempre das props, já atualizado pelas marcações.
  const [vendoId, setVendoId] = useState<number | null>(null);
  const vendo = planos.find((p) => p.id === vendoId) ?? null;
  const [pendente, startTransition] = useTransition();

  function sugeridos() {
    startTransition(async () => {
      const r = await criarProdutosSugeridos();
      if (!r.ok) return void toast.error(r.erro);
      toast.success("Produtos cadastrados");
    });
  }

  function excluir(m: MovimentoEstoque) {
    const oQue = m.tipo === "compra" ? "a compra" : "a apuração";
    if (!confirm(`Excluir ${oQue} de ${m.produto} em ${formatarData(m.data)}?`))
      return;
    startTransition(async () => {
      const r = await excluirMovimento(m.id);
      if (!r.ok) return void toast.error(r.erro);
      toast.success("Movimento excluído");
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        <Button
          onClick={() => setRegistro({ tipo: "apuracao" })}
          disabled={!produtos.length}
        >
          <ClipboardCheck data-icon="inline-start" />
          Apurar saldo
        </Button>
        <Button
          variant="outline"
          onClick={() => setRegistro({ tipo: "compra" })}
          disabled={!produtos.length}
        >
          <ShoppingCart data-icon="inline-start" />
          Registrar compra
        </Button>
        <Button
          variant="outline"
          onClick={() => setRegistro({ tipo: "plano" })}
          disabled={!produtos.length}
        >
          <ListPlus data-icon="inline-start" />
          Planejar compra
        </Button>
        <Button variant="outline" onClick={() => setProdutoEmEdicao({})}>
          <Plus data-icon="inline-start" />
          Novo produto
        </Button>
      </div>

      <Tabs value={aba} onValueChange={(v) => trocarAba(v as Aba)}>
        <TabsList className="max-sm:w-full">
          <TabsTrigger value="produtos">Produtos</TabsTrigger>
          <TabsTrigger value="planejadas">
            <span className="sm:hidden">Planejadas</span>
            <span className="max-sm:hidden">Compras planejadas</span>
            {abertos > 0 && (
              <Badge variant="secondary" className="tabular-nums">
                {abertos}
              </Badge>
            )}
          </TabsTrigger>
          <TabsTrigger value="historico">Histórico</TabsTrigger>
        </TabsList>

        <TabsContent value="produtos">
          {!produtos.length ? (
            <Card>
              <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
                <Package className="size-8 text-muted-foreground" />
                <div>
                  <p className="font-medium">Nenhum produto no estoque</p>
                  <p className="text-sm text-muted-foreground">
                    Cadastre o que costuma comprar no supermercado, como arroz,
                    café e açúcar.
                  </p>
                </div>
                <div className="flex flex-wrap justify-center gap-2">
                  <Button onClick={() => setProdutoEmEdicao({})}>
                    Cadastrar produto
                  </Button>
                  <Button
                    variant="outline"
                    onClick={sugeridos}
                    disabled={pendente}
                  >
                    Usar uma lista básica
                  </Button>
                </div>
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardHeader>
                <CardTitle>Produtos</CardTitle>
                <CardDescription>
                  Saldo atual de cada produto. O consumo por dia vem das
                  apurações dos últimos 60 dias.
                </CardDescription>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-muted-foreground">
                    <tr className="border-b">
                      <th
                        scope="col"
                        className="py-2 pr-3 text-left font-medium"
                      >
                        Produto
                      </th>
                      <th
                        scope="col"
                        className="px-3 py-2 text-right font-medium"
                      >
                        Saldo
                      </th>
                      <th
                        scope="col"
                        className="hidden px-3 py-2 text-right font-medium sm:table-cell"
                      >
                        Consumo/dia
                      </th>
                      <th
                        scope="col"
                        className="px-3 py-2 text-left font-medium"
                      >
                        Dura
                      </th>
                      <th
                        scope="col"
                        className="hidden px-3 py-2 text-left font-medium md:table-cell"
                      >
                        Última apuração
                      </th>
                      <th
                        scope="col"
                        className="hidden py-2 pl-3 text-left font-medium md:table-cell"
                      >
                        Última compra
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {produtos.map((p) => (
                      <tr key={p.id} className="border-b last:border-0">
                        <td className="py-2 pr-3">
                          <button
                            type="button"
                            className="text-left font-medium underline-offset-2 hover:underline"
                            onClick={() => setProdutoEmEdicao(p)}
                          >
                            {p.nome}
                          </button>
                        </td>
                        <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">
                          {formatarQuantidade(p.saldo, p.unidade)}
                        </td>
                        <td className="hidden px-3 py-2 text-right whitespace-nowrap text-muted-foreground tabular-nums sm:table-cell">
                          {p.consumoDia === null
                            ? "—"
                            : formatarQuantidade(
                                arredondar(p.consumoDia),
                                p.unidade,
                              )}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          <Duracao produto={p} />
                        </td>
                        <td className="hidden px-3 py-2 text-muted-foreground tabular-nums md:table-cell">
                          {p.ultimaApuracao
                            ? formatarData(p.ultimaApuracao)
                            : "—"}
                        </td>
                        <td className="hidden py-2 pl-3 text-muted-foreground tabular-nums md:table-cell">
                          {p.ultimaCompra ? formatarData(p.ultimaCompra) : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="planejadas">
          {planos.length ? (
            <PlanosCard
              planos={planos}
              onVer={(plano) => setVendoId(plano.id)}
              produtos={produtos}
              onEditar={(plano) => setRegistro({ tipo: "plano", plano })}
              onComprar={(plano) => setRegistro({ tipo: "compra", plano })}
            />
          ) : (
            <Vazio
              titulo="Nenhuma compra planejada"
              texto="Monte a lista do que pretende comprar e use-a no mercado, marcando o que já pegou."
            >
              <Button
                onClick={() => setRegistro({ tipo: "plano" })}
                disabled={!produtos.length}
              >
                <ListPlus data-icon="inline-start" />
                Planejar compra
              </Button>
            </Vazio>
          )}
        </TabsContent>

        <TabsContent value="historico">
          {movimentos.length ? (
            <Card>
              <CardHeader>
                <CardTitle>Histórico</CardTitle>
                <CardDescription>
                  Compras e apurações mais recentes.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ul className="divide-y text-sm">
                  {movimentos.map((m) => (
                    <li key={m.id} className="flex items-center gap-3 py-2">
                      <span className="w-20 shrink-0 text-muted-foreground tabular-nums">
                        {formatarData(m.data)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">{m.produto}</p>
                        <p className="text-xs text-muted-foreground">
                          {m.tipo === "compra" ? (
                            <>
                              Compra de{" "}
                              {formatarQuantidade(m.quantidade, m.unidade)}
                            </>
                          ) : (
                            <>
                              Apuração:{" "}
                              {formatarQuantidade(m.quantidade, m.unidade)}
                              {m.consumo !== null &&
                                (m.consumo >= 0
                                  ? ` · consumo ${formatarQuantidade(m.consumo, m.unidade)}`
                                  : ` · ${formatarQuantidade(-m.consumo, m.unidade)} a mais que o saldo`)}
                            </>
                          )}
                        </p>
                      </div>
                      <Badge
                        variant={m.tipo === "compra" ? "secondary" : "outline"}
                        className="max-sm:hidden"
                      >
                        {m.tipo === "compra" ? "Compra" : "Apuração"}
                      </Badge>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Excluir movimento"
                        disabled={pendente}
                        onClick={() => excluir(m)}
                      >
                        <Trash2 />
                      </Button>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          ) : (
            <Vazio
              titulo="Nada no histórico"
              texto="As compras e apurações registradas aparecem aqui."
            />
          )}
        </TabsContent>
      </Tabs>

      <ProdutoSheet
        produto={produtoEmEdicao}
        onClose={() => setProdutoEmEdicao(undefined)}
      />
      <PlanoVerDialog
        plano={vendo}
        produtos={produtos}
        onClose={() => setVendoId(null)}
        onComprar={(plano) => {
          setVendoId(null);
          setRegistro({ tipo: "compra", plano });
        }}
      />
      <RegistrarDialog
        registro={registro}
        produtos={produtos}
        hoje={hoje}
        onClose={() => setRegistro(null)}
      />
    </div>
  );
}

/** Consumo diário com no máximo 3 casas, sem virar "0" quando é pequeno. */
function arredondar(n: number) {
  return n >= 0.001 ? Math.round(n * 1000) / 1000 : n;
}

function Duracao({ produto: p }: { produto: ProdutoEstoque }) {
  // Sem compra nem apuração ainda: não dá para dizer que acabou.
  if (!p.ultimaApuracao && !p.ultimaCompra) {
    return <span className="text-muted-foreground">—</span>;
  }
  if (p.saldo <= 0) return <Badge variant="destructive">Acabou</Badge>;
  if (p.diasRestantes === null)
    return <span className="text-muted-foreground">—</span>;
  const texto = p.diasRestantes === 1 ? "~1 dia" : `~${p.diasRestantes} dias`;
  if (p.diasRestantes <= DIAS_ALERTA) {
    return (
      <span
        className="font-medium text-amber-600 dark:text-amber-400"
        title="Acabando"
      >
        {texto}
        <span className="max-sm:hidden"> · acabando</span>
      </span>
    );
  }
  return <span className="text-muted-foreground">{texto}</span>;
}

function Vazio({
  titulo,
  texto,
  children,
}: {
  titulo: string;
  texto: string;
  children?: React.ReactNode;
}) {
  return (
    <Card>
      <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
        <div>
          <p className="font-medium">{titulo}</p>
          <p className="text-sm text-muted-foreground">{texto}</p>
        </div>
        {children}
      </CardContent>
    </Card>
  );
}
