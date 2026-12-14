import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { faturasDosMeses, type StatusFatura } from "@/lib/faturas/despezzas";
import { formatarBRL } from "@/lib/format";

const TITULO = "Faturas do mês";
const A_PAGAR: StatusFatura[] = ["OPEN", "CLOSED", "LATE"];

/** Faturas dos cartões com vencimento no mês (do que está guardado; busca só o que faltar). */
async function consultar(mes: string) {
  try {
    const r = await faturasDosMeses([mes]);
    if (!r.cartoes.length) return null;
    const faturas = Object.values(r.meses[0]?.faturas ?? {}).flatMap((f) => (f && f.valor ? [f] : []));
    return {
      total: faturas.reduce((s, f) => s + f.valor, 0),
      quantas: faturas.length,
      aPagar: faturas.filter((f) => A_PAGAR.includes(f.status)).reduce((s, f) => s + f.saldo, 0),
      todasPagas: faturas.length > 0 && faturas.every((f) => f.status === "PAID"),
      incompleto: !!r.erro,
    };
  } catch (e) {
    console.error(e);
    return null;
  }
}

/** Indicador do dashboard com o total das faturas de cartão que vencem no mês. */
export async function FaturasMes({ mes }: { mes: string }) {
  const r = await consultar(mes);
  return (
    <Card size="sm" className="relative">
      <CardHeader>
        <CardDescription>
          {/* O cartão inteiro leva à página de faturas. */}
          <Link href={`/faturas?ano=${mes.slice(0, 4)}`} className="after:absolute after:inset-0">
            {TITULO}
          </Link>
        </CardDescription>
        <CardTitle className="text-2xl tabular-nums">{r ? formatarBRL(r.total) : "—"}</CardTitle>
      </CardHeader>
      <CardContent className="text-xs text-muted-foreground">
        {!r
          ? "Não foi possível consultar o Despezzas"
          : !r.quantas
            ? "Nenhuma fatura vence neste mês"
            : [
                `${r.quantas} ${r.quantas === 1 ? "fatura" : "faturas"}`,
                r.todasPagas ? "todas pagas" : r.aPagar > 0 ? `a pagar ${formatarBRL(r.aPagar)}` : null,
                r.incompleto ? "algumas não consultadas" : null,
              ]
                .filter(Boolean)
                .join(" · ")}
      </CardContent>
    </Card>
  );
}

export function FaturasMesCarregando() {
  return (
    <Card size="sm">
      <CardHeader>
        <CardDescription>{TITULO}</CardDescription>
        <Skeleton className="h-8 w-36" />
      </CardHeader>
      <CardContent>
        <Skeleton className="h-4 w-44" />
      </CardContent>
    </Card>
  );
}
