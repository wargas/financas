import { Suspense } from "react";
import Link from "next/link";
import { TriangleAlert } from "lucide-react";
import { EsqueletoPagina } from "@/components/esqueleto-pagina";
import { PageHeader } from "@/components/page-header";
import { ProjecaoChart } from "@/components/projecao/projecao-chart";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { LIMITE_ALERTA_CAIXA } from "@financas/core/caixa/tipos";
import { formatarCompetencia, formatarData } from "@financas/core/datas";
import { formatarBRL } from "@financas/core/format";
import { projecaoDeSaldo } from "@financas/core/projecao/queries";
import {
  HORIZONTES,
  lerHorizonte,
  type FaturaProjetada,
  type Horizonte,
  type Projecao,
} from "@financas/core/projecao/tipos";
import { requireUser } from "@/lib/session";
import { cn } from "@/lib/utils";

const TITULO = "Projeção de saldo";

export default function ProjecaoPage({ searchParams }: PageProps<"/projecao">) {
  return (
    <Suspense
      fallback={
        <>
          <PageHeader titulo={TITULO} />
          <EsqueletoPagina
            cards={3}
            grafico
            tabela
            rotulo="Carregando a projeção"
          />
        </>
      }
    >
      <Conteudo searchParams={searchParams} />
    </Suspense>
  );
}

async function Conteudo({
  searchParams,
}: Pick<PageProps<"/projecao">, "searchParams">) {
  const user = await requireUser();
  const horizonte = lerHorizonte((await searchParams).meses);
  const p = await projecaoDeSaldo(user.id, horizonte);

  return (
    <>
      <PageHeader atualizar titulo={TITULO}>
        <EscolhaHorizonte atual={horizonte} />
      </PageHeader>
      <main className="flex flex-1 flex-col gap-4 p-4 md:p-6">
        <Resumo p={p} />

        <Card>
          <CardHeader>
            <CardTitle>Saldo dia a dia</CardTitle>
            <CardDescription>
              De hoje até {formatarData(p.ate)}: o caixa já lançado e as faturas
              dos cartões que ainda não estão nele.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ProjecaoChart dias={p.dias} minimo={p.minimo} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Mês a mês</CardTitle>
            <CardDescription>
              No mês atual, só o que vem depois de hoje.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <PorMes p={p} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Faturas previstas fora do caixa</CardTitle>
            <CardDescription>
              Faturas com vencimento no período que não estão no caixa nem pagas
              no banco. Vale o maior entre a soma no app (com as assinaturas do
              cartão ainda não lançadas) e o que falta pagar no banco; na fatura
              aberta, a projeção no fechamento, que soma as compras à vista
              esperadas até lá (a média das últimas faturas).
              {p.erro && (
                <span className="mt-1 block text-amber-700 dark:text-amber-400">
                  Não deu para consultar o Despezzas ({p.erro}); valem as
                  faturas guardadas.
                </span>
              )}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Faturas faturas={p.faturas} />
          </CardContent>
        </Card>
      </main>
    </>
  );
}

function EscolhaHorizonte({ atual }: { atual: Horizonte }) {
  return (
    <nav className="flex items-center gap-1" aria-label="Período da projeção">
      {HORIZONTES.map((n) => (
        <Link
          key={n}
          href={`/projecao?meses=${n}`}
          aria-current={n === atual ? "page" : undefined}
          className={buttonVariants({
            variant: n === atual ? "secondary" : "ghost",
            size: "sm",
          })}
        >
          {n} meses
        </Link>
      ))}
    </nav>
  );
}

function Resumo({ p }: { p: Projecao }) {
  const alerta = p.minimo !== null && p.minimo.saldo < LIMITE_ALERTA_CAIXA;
  return (
    <section className="grid gap-4 sm:grid-cols-3">
      <Card>
        <CardHeader>
          <CardDescription>Saldo hoje</CardDescription>
          <CardTitle className="text-2xl tabular-nums">
            {formatarBRL(p.saldoHoje)}
          </CardTitle>
        </CardHeader>
      </Card>
      <Card
        className={cn(
          alerta && "ring-1 ring-amber-500/60 dark:ring-amber-400/50",
        )}
      >
        <CardHeader>
          <CardDescription className="flex items-center gap-1.5">
            {alerta && (
              <TriangleAlert className="size-4 text-amber-600 dark:text-amber-400" />
            )}
            Menor saldo futuro
          </CardDescription>
          <CardTitle
            className={cn(
              "text-2xl tabular-nums",
              p.minimo && p.minimo.saldo < 0 && "text-destructive",
            )}
          >
            {formatarBRL(p.minimo?.saldo ?? p.saldoHoje)}
          </CardTitle>
          <CardDescription>
            {p.minimo
              ? `em ${formatarData(p.minimo.data)}${alerta ? ` · abaixo de ${formatarBRL(LIMITE_ALERTA_CAIXA)}` : ""}`
              : "nada muda no período"}
          </CardDescription>
        </CardHeader>
      </Card>
      <Card>
        <CardHeader>
          <CardDescription>Saldo em {formatarData(p.ate)}</CardDescription>
          <CardTitle
            className={cn(
              "text-2xl tabular-nums",
              p.saldoFinal < 0 && "text-destructive",
            )}
          >
            {formatarBRL(p.saldoFinal)}
          </CardTitle>
          <CardDescription className="tabular-nums">
            {formatarBRL(p.saldoFinal - p.saldoHoje)} em relação a hoje
          </CardDescription>
        </CardHeader>
      </Card>
    </section>
  );
}

function PorMes({ p }: { p: Projecao }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Mês</TableHead>
          <TableHead className="text-right">Entradas</TableHead>
          <TableHead className="text-right">Saídas no caixa</TableHead>
          <TableHead className="text-right">Faturas previstas</TableHead>
          <TableHead className="text-right">Saldo no fim</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {p.porMes.map((m) => (
          <TableRow key={m.mes}>
            <TableCell className="font-medium">
              <Link
                href={`/caixa?mes=${m.mes}`}
                className="underline-offset-2 hover:underline"
              >
                {formatarCompetencia(m.mes)}
              </Link>
            </TableCell>
            <Valor v={m.entradas} />
            <Valor v={m.saidas} />
            <Valor v={m.faturas} />
            <TableCell
              className={cn(
                "text-right font-medium tabular-nums",
                m.saldoFinal < 0 && "text-destructive",
              )}
            >
              {formatarBRL(m.saldoFinal)}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function Valor({ v }: { v: number }) {
  return (
    <TableCell
      className={cn("text-right tabular-nums", !v && "text-muted-foreground")}
    >
      {v ? formatarBRL(v) : "—"}
    </TableCell>
  );
}

function Faturas({ faturas }: { faturas: FaturaProjetada[] }) {
  if (!faturas.length)
    return (
      <p className="text-sm text-muted-foreground">
        Todas as faturas do período já estão no caixa ou pagas.
      </p>
    );
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Entra em</TableHead>
          <TableHead>Cartão</TableHead>
          <TableHead className="text-right">No app</TableHead>
          <TableHead className="text-right">Assinaturas</TableHead>
          <TableHead className="text-right">No banco</TableHead>
          <TableHead className="text-right">À vista estimado</TableHead>
          <TableHead className="text-right">Na projeção</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {faturas.map((f) => (
          <TableRow key={`${f.cartaoId}:${f.mes}`}>
            <TableCell className="tabular-nums">
              {formatarData(f.data)}
              {f.atrasada && (
                <span className="ml-1.5 text-xs text-destructive">vencida</span>
              )}
            </TableCell>
            <TableCell>
              <Link
                href={`/faturas/${encodeURIComponent(f.cartaoId)}/${f.mes}`}
                className="underline-offset-2 hover:underline"
              >
                {f.cartao} · {formatarCompetencia(f.mes)}
              </Link>
            </TableCell>
            <Valor v={f.noApp} />
            <Valor v={f.assinaturas} />
            <TableCell
              className={cn(
                "text-right tabular-nums",
                f.banco === null && "text-muted-foreground",
              )}
            >
              {f.banco === null ? "—" : formatarBRL(f.banco)}
            </TableCell>
            <Valor v={f.aVistaEstimado} />
            <TableCell className="text-right font-medium tabular-nums">
              {formatarBRL(f.valor)}
              <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                {f.fonte === "banco"
                  ? "banco"
                  : f.fonte === "projecao"
                    ? "projeção"
                    : "app"}
              </span>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
