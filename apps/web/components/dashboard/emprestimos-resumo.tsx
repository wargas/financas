import Link from "next/link";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatarData, hojeISO } from "@financas/core/datas";
import { resumoEmprestimo } from "@financas/core/emprestimos/calculo";
import { emprestimosDoUsuario } from "@financas/core/emprestimos/queries";
import { formatarBRL } from "@financas/core/format";

/** Quantos empréstimos listar no cartão; o resto fica na página. */
const LIMITE = 5;

function Cabecalho() {
  return (
    <CardHeader>
      <CardTitle>Empréstimos</CardTitle>
      <CardDescription>
        Próximas parcelas dos{" "}
        <Link href="/emprestimos" className="underline underline-offset-2">
          empréstimos
        </Link>
      </CardDescription>
    </CardHeader>
  );
}

/** Cartão do dashboard com os empréstimos em andamento e a próxima parcela de cada um. */
export async function EmprestimosResumo({ userId }: { userId: string }) {
  const hoje = hojeISO();
  const ativos = (await emprestimosDoUsuario(userId))
    .map((e) => ({
      e,
      r: resumoEmprestimo({ ...e, taxa: e.taxaPercentual / 100 }, hoje),
    }))
    .filter(({ r }) => !r.quitado)
    // Os com data por ordem de vencimento; os sem data no fim.
    .sort((a, b) =>
      (a.r.proxima ?? "9999").localeCompare(b.r.proxima ?? "9999"),
    );
  // Só o balão em aberto não conta como parcela do mês.
  const parcelas = ativos.reduce(
    (s, { e, r }) => s + (r.restantes === 0 ? 0 : e.parcela),
    0,
  );
  const saldo = ativos.reduce((s, { r }) => s + (r.saldo ?? 0), 0);
  const comSaldo = ativos.some(({ r }) => r.saldo !== null);

  return (
    <Card>
      <Cabecalho />
      <CardContent className="grid grid-cols-[minmax(0,1fr)] gap-4 text-sm">
        {!ativos.length ? (
          <p className="text-muted-foreground">
            Nenhum empréstimo em andamento.
          </p>
        ) : (
          <>
            <dl className="grid grid-cols-2 gap-2">
              <div>
                <dt className="text-xs text-muted-foreground">
                  Parcelas por mês
                </dt>
                <dd className="text-lg font-medium tabular-nums">
                  {formatarBRL(parcelas)}
                </dd>
              </div>
              {comSaldo && (
                <div>
                  <dt className="text-xs text-muted-foreground">
                    Saldo devedor
                  </dt>
                  <dd className="text-lg font-medium tabular-nums">
                    {formatarBRL(saldo)}
                  </dd>
                </div>
              )}
            </dl>
            <ul className="grid grid-cols-[minmax(0,1fr)] gap-2">
              {ativos.slice(0, LIMITE).map(({ e, r }) => (
                <li
                  key={e.id}
                  className="flex items-baseline justify-between gap-2"
                >
                  <span className="min-w-0">
                    <span className="block truncate font-medium">
                      {e.descricao}
                    </span>
                    {r.proximaNumero !== null && (
                      <span className="block text-xs text-muted-foreground">
                        {r.proximaBalao
                          ? "parcela balão"
                          : `parcela ${r.proximaNumero} de ${e.prazo}`}
                      </span>
                    )}
                  </span>
                  <span className="shrink-0 text-right tabular-nums">
                    {formatarBRL(r.proximaBalao ? r.balaoFinal : e.parcela)}
                    {r.proxima && (
                      <span className="block text-xs text-muted-foreground">
                        {r.proxima < hoje ? "atrasada desde" : "em"}{" "}
                        {formatarData(r.proxima)}
                      </span>
                    )}
                  </span>
                </li>
              ))}
              {ativos.length > LIMITE && (
                <li className="text-xs text-muted-foreground">
                  e mais {ativos.length - LIMITE}
                </li>
              )}
            </ul>
          </>
        )}
      </CardContent>
    </Card>
  );
}

export function EmprestimosResumoCarregando() {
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
