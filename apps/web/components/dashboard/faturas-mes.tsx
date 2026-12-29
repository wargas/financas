import Link from "next/link";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { MENSAGEM_SEM_CREDENCIAIS } from "@financas/core/despezzas";
import { faturasDosMeses, type StatusFatura } from "@financas/core/faturas/despezzas";
import { formatarCompetencia } from "@financas/core/datas";
import { formatarBRL } from "@financas/core/format";

const TITULO = "Faturas do mês";
const tituloProximo = (mes: string) =>
  `Faturas a pagar em ${formatarCompetencia(mes)}`;
const A_PAGAR: StatusFatura[] = ["OPEN", "CLOSED", "LATE", "FUTURE"];

/** Faturas dos cartões com vencimento no mês (do que está guardado; busca só o que faltar). */
async function consultar(userId: string, mes: string) {
  try {
    const r = await faturasDosMeses(userId, [mes]);
    if (!r.cartoes.length)
      return r.erro === MENSAGEM_SEM_CREDENCIAIS
        ? ("sem_credenciais" as const)
        : null;
    const faturas = Object.values(r.meses[0]?.faturas ?? {}).flatMap((f) =>
      f && f.valor ? [f] : [],
    );
    return {
      total: faturas.reduce((s, f) => s + f.valor, 0),
      quantas: faturas.length,
      aPagar: faturas
        .filter((f) => A_PAGAR.includes(f.status))
        .reduce((s, f) => s + f.saldo, 0),
      todasPagas:
        faturas.length > 0 && faturas.every((f) => f.status === "PAID"),
      incompleto: !!r.erro,
    };
  } catch (e) {
    console.error(e);
    return null;
  }
}

/**
 * Indicador do dashboard com as faturas de cartão que vencem no mês.
 * Com `proximo`, destaca o que falta pagar (fatura ainda aberta ou futura) em vez do total.
 */
export async function FaturasMes({
  userId,
  mes,
  proximo = false,
}: {
  userId: string;
  mes: string;
  proximo?: boolean;
}) {
  const consulta = await consultar(userId, mes);
  const semCredenciais = consulta === "sem_credenciais";
  const r = semCredenciais ? null : consulta;
  const falha = semCredenciais
    ? "Cadastre as credenciais do Despezzas em Configurações"
    : "Não foi possível consultar o Despezzas";
  if (proximo) {
    return (
      <Moldura
        mes={mes}
        titulo={tituloProximo(mes)}
        valor={r ? formatarBRL(r.aPagar) : "—"}
      >
        {!r
          ? falha
          : !r.quantas
            ? "Nenhuma fatura vence no próximo mês"
            : [
                `${r.quantas} ${r.quantas === 1 ? "fatura" : "faturas"} no próximo mês`,
                r.todasPagas
                  ? "todas pagas"
                  : r.total !== r.aPagar
                    ? `total ${formatarBRL(r.total)}`
                    : null,
                r.incompleto ? "algumas não consultadas" : null,
              ]
                .filter(Boolean)
                .join(" · ")}
      </Moldura>
    );
  }
  return (
    <Moldura mes={mes} titulo={TITULO} valor={r ? formatarBRL(r.total) : "—"}>
      {!r
        ? falha
        : !r.quantas
          ? "Nenhuma fatura vence neste mês"
          : [
              `${r.quantas} ${r.quantas === 1 ? "fatura" : "faturas"}`,
              r.todasPagas
                ? "todas pagas"
                : r.aPagar > 0
                  ? `a pagar ${formatarBRL(r.aPagar)}`
                  : null,
              r.incompleto ? "algumas não consultadas" : null,
            ]
              .filter(Boolean)
              .join(" · ")}
    </Moldura>
  );
}

function Moldura({
  mes,
  titulo,
  valor,
  children,
}: {
  mes: string;
  titulo: string;
  valor: string;
  children: React.ReactNode;
}) {
  return (
    <Card size="sm" className="relative">
      <CardHeader>
        <CardDescription>
          {/* O cartão inteiro leva à página de faturas. */}
          <Link
            href={`/faturas?ano=${mes.slice(0, 4)}`}
            className="after:absolute after:inset-0"
          >
            {titulo}
          </Link>
        </CardDescription>
        <CardTitle className="text-2xl tabular-nums">{valor}</CardTitle>
      </CardHeader>
      <CardContent className="text-xs text-muted-foreground">
        {children}
      </CardContent>
    </Card>
  );
}

/** `mesProximo`: esqueleto do indicador das faturas do próximo mês. */
export function FaturasMesCarregando({ mesProximo }: { mesProximo?: string }) {
  return (
    <Card size="sm">
      <CardHeader>
        <CardDescription>
          {mesProximo ? tituloProximo(mesProximo) : TITULO}
        </CardDescription>
        <Skeleton className="h-8 w-36" />
      </CardHeader>
      <CardContent>
        <Skeleton className="h-4 w-44" />
      </CardContent>
    </Card>
  );
}
