import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { hojeISO } from "@/lib/datas";
import { estoqueDoUsuario, planosDoUsuario } from "@/lib/estoque/queries";
import {
  DIAS_ALERTA,
  formatarQuantidade,
  type ProdutoEstoque,
} from "@/lib/estoque/tipos";

/** Quantos produtos listar no cartão; o resto vai para a página do estoque. */
const LIMITE = 6;

function Cabecalho() {
  return (
    <CardHeader>
      <CardTitle>Estoque</CardTitle>
      <CardDescription>
        Produtos acabando no{" "}
        <Link href="/estoque" className="underline underline-offset-2">
          estoque
        </Link>
      </CardDescription>
    </CardHeader>
  );
}

/** Acabou (já teve compra ou apuração e o saldo zerou) ou dura até DIAS_ALERTA dias. */
function precisaComprar(p: ProdutoEstoque) {
  const teveMovimento = !!(p.ultimaApuracao || p.ultimaCompra);
  if (teveMovimento && p.saldo <= 0) return true;
  return p.diasRestantes !== null && p.diasRestantes <= DIAS_ALERTA;
}

/** Os que acabaram antes, depois os que duram menos. */
const urgencia = (p: ProdutoEstoque) => (p.saldo <= 0 ? -1 : p.diasRestantes!);

/** Cartão do dashboard com os produtos acabando e as compras planejadas em aberto. */
export async function EstoqueResumo({ userId }: { userId: string }) {
  const [{ produtos }, planos] = await Promise.all([
    estoqueDoUsuario(userId, hojeISO()),
    planosDoUsuario(userId),
  ]);
  const acabando = produtos
    .filter(precisaComprar)
    .sort((a, b) => urgencia(a) - urgencia(b));
  const abertos = planos.filter((p) => !p.compradoEm).length;

  return (
    <Card>
      <Cabecalho />
      <CardContent className="grid gap-4 text-sm">
        {!produtos.length ? (
          <p className="text-muted-foreground">
            Nenhum produto cadastrado no estoque.
          </p>
        ) : !acabando.length ? (
          <p className="text-muted-foreground">
            Nenhum produto acabando ·{" "}
            {produtos.length === 1
              ? "1 produto"
              : `${produtos.length} produtos`}
          </p>
        ) : (
          <ul className="grid gap-2">
            {acabando.slice(0, LIMITE).map((p) => (
              <li
                key={p.id}
                className="flex items-baseline justify-between gap-2"
              >
                <span className="truncate font-medium">{p.nome}</span>
                <span className="flex shrink-0 items-baseline gap-2">
                  <span className="tabular-nums text-muted-foreground">
                    {formatarQuantidade(Math.max(p.saldo, 0), p.unidade)}
                  </span>
                  {p.saldo <= 0 ? (
                    <Badge variant="destructive">Acabou</Badge>
                  ) : (
                    <span className="font-medium text-amber-600 dark:text-amber-400">
                      {p.diasRestantes === 1
                        ? "~1 dia"
                        : `~${p.diasRestantes} dias`}
                    </span>
                  )}
                </span>
              </li>
            ))}
            {acabando.length > LIMITE && (
              <li className="text-xs text-muted-foreground">
                e mais {acabando.length - LIMITE}
              </li>
            )}
          </ul>
        )}
        {abertos > 0 && (
          <Link
            href="/estoque?aba=planejadas"
            className="text-xs text-muted-foreground underline underline-offset-2"
          >
            {abertos === 1
              ? "1 compra planejada em aberto"
              : `${abertos} compras planejadas em aberto`}
          </Link>
        )}
      </CardContent>
    </Card>
  );
}

export function EstoqueResumoCarregando() {
  return (
    <Card>
      <Cabecalho />
      <CardContent className="grid gap-2">
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-2/3" />
      </CardContent>
    </Card>
  );
}
