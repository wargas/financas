import { Suspense } from "react";
import Link from "next/link";
import { ArrowRight, CircleHelp, TriangleAlert } from "lucide-react";
import { Indicador } from "@/components/dashboard/indicador";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { COR_TEXTO_DESPESA, COR_TEXTO_RECEITA } from "@/lib/cores";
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
  TableFooter,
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
      <PageHeader
        atualizar
        titulo={TITULO}
        inicio={<EscolhaHorizonte atual={horizonte} />}
      />
      <main className="flex flex-1 flex-col gap-4 p-4 md:p-6">
        {p.erro && (
          <p className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-sm">
            <TriangleAlert className="size-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>
              Não deu para consultar o Despezzas; as faturas usam os valores
              guardados.
              <span className="ml-1 text-muted-foreground">({p.erro})</span>
            </span>
          </p>
        )}
        <Resumo p={p} />
        <AvisoMinimo p={p} />

        <Card>
          <CardHeader>
            <CardTitle>Saldo dia a dia</CardTitle>
            <CardDescription>
              De hoje até {formatarData(p.ate)}: o caixa já lançado e as faturas
              dos cartões que ainda não estão nele. Clique num dia para abrir o
              caixa do mês.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ProjecaoChart dias={p.dias} minimo={p.minimo} faturas={p.faturas} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Mês a mês</CardTitle>
            <CardDescription>
              No mês atual, só o que vem depois de hoje. O menor saldo mostra o
              aperto do meio do mês, que o saldo no fim esconde.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <PorMes p={p} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-1.5">
              Faturas previstas fora do caixa
              <ComoCalcula />
            </CardTitle>
            <CardDescription>
              Faturas com vencimento no período que ainda não estão no caixa nem
              pagas no banco. Passe o mouse no valor para ver a conta.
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
    <nav
      className="inline-flex rounded-lg bg-muted p-0.5"
      aria-label="Período da projeção"
    >
      {HORIZONTES.map((n) => (
        <Link
          key={n}
          href={`/projecao?meses=${n}`}
          aria-current={n === atual ? "page" : undefined}
          className={cn(
            "rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap text-muted-foreground transition-colors",
            n === atual && "bg-background text-foreground shadow-sm",
          )}
        >
          {n} meses
        </Link>
      ))}
    </nav>
  );
}

/** Dias entre duas datas YYYY-MM-DD. */
const diasEntre = (de: string, ate: string) =>
  Math.round((Date.parse(ate) - Date.parse(de)) / 86_400_000);

function Resumo({ p }: { p: Projecao }) {
  const alerta = p.minimo !== null && p.minimo.saldo < LIMITE_ALERTA_CAIXA;
  const variacao = p.saldoFinal - p.saldoHoje;
  const dias = p.minimo ? diasEntre(p.hoje, p.minimo.data) : 0;
  return (
    <section className="grid gap-3 sm:grid-cols-3">
      <Indicador
        destaque
        titulo="Saldo hoje"
        valor={formatarBRL(p.saldoHoje)}
        tom={p.saldoHoje < 0 ? "negativo" : "normal"}
        detalhe="Tudo o que já está no caixa até hoje"
        href="/caixa"
      />
      <Indicador
        destaque
        titulo="Menor saldo futuro"
        valor={formatarBRL(p.minimo?.saldo ?? p.saldoHoje)}
        tom={
          p.minimo && p.minimo.saldo < 0
            ? "negativo"
            : alerta
              ? "atencao"
              : "normal"
        }
        selo={
          alerta
            ? {
                texto: `abaixo de ${formatarBRL(LIMITE_ALERTA_CAIXA)}`,
                tom: p.minimo!.saldo < 0 ? "ruim" : "atencao",
              }
            : null
        }
        detalhe={
          p.minimo
            ? `Em ${formatarData(p.minimo.data)} · daqui a ${dias} ${dias === 1 ? "dia" : "dias"}`
            : "Nada muda no período"
        }
      />
      <Indicador
        destaque
        titulo={`Saldo em ${formatarData(p.ate)}`}
        valor={formatarBRL(p.saldoFinal)}
        tom={p.saldoFinal < 0 ? "negativo" : "normal"}
        selo={{
          texto: `${variacao >= 0 ? "+" : "−"}${formatarBRL(Math.abs(variacao))} vs hoje`,
          tom: variacao >= 0 ? "bom" : "ruim",
        }}
        detalhe={`Fim do horizonte de ${p.horizonte} meses`}
      />
    </section>
  );
}

/** Quando o mínimo fica abaixo do limite: quanto falta e o que derruba o saldo. */
function AvisoMinimo({ p }: { p: Projecao }) {
  if (!p.minimo || p.minimo.saldo >= LIMITE_ALERTA_CAIXA) return null;
  const falta = LIMITE_ALERTA_CAIXA - p.minimo.saldo;
  const mes = p.minimo.data.slice(0, 7);
  return (
    <section className="flex flex-col gap-2 rounded-xl border border-amber-500/40 bg-amber-500/5 p-3 text-sm md:flex-row md:items-start md:gap-4">
      <div className="flex min-w-0 flex-1 gap-2">
        <TriangleAlert className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
        <div className="flex min-w-0 flex-col gap-1.5">
          <p>
            Faltam{" "}
            <strong className="font-semibold tabular-nums">
              {formatarBRL(falta)}
            </strong>{" "}
            para manter {formatarBRL(LIMITE_ALERTA_CAIXA)} no caixa em{" "}
            {formatarData(p.minimo.data)}.
            {p.maioresSaidas.length > 0 && (
              <span className="text-muted-foreground">
                {" "}
                As maiores saídas até lá:
              </span>
            )}
          </p>
          {p.maioresSaidas.length > 0 && (
            <ul className="flex flex-wrap gap-1.5">
              {p.maioresSaidas.map((s, i) => (
                <li
                  key={`${s.data}:${i}`}
                  className="flex items-center gap-1.5 rounded-full border bg-background px-2.5 py-0.5 text-xs"
                >
                  <span className="text-muted-foreground tabular-nums">
                    {formatarData(s.data).slice(0, 5)}
                  </span>
                  <span className="max-w-48 truncate">{s.descricao}</span>
                  <span
                    className={cn("font-medium tabular-nums", COR_TEXTO_DESPESA)}
                  >
                    − {formatarBRL(s.valor)}
                  </span>
                  {s.fatura && (
                    <span className="text-muted-foreground">(estimada)</span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      <Link
        href={`/caixa?mes=${mes}`}
        className={cn(
          buttonVariants({ variant: "outline", size: "sm" }),
          "shrink-0 self-start bg-background",
        )}
      >
        Ver o caixa de {formatarCompetencia(mes)}
        <ArrowRight />
      </Link>
    </section>
  );
}

function PorMes({ p }: { p: Projecao }) {
  const maior = Math.max(...p.porMes.map((m) => m.saldoFinal), 1);
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Mês</TableHead>
          <TableHead className="text-right">Entradas</TableHead>
          <TableHead className="text-right">Saídas no caixa</TableHead>
          <TableHead className="text-right">Faturas previstas</TableHead>
          <TableHead className="text-right">Resultado</TableHead>
          <TableHead className="text-right">Menor saldo</TableHead>
          <TableHead className="text-right">Saldo no fim</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {p.porMes.map((m) => {
          const resultado = m.entradas - m.saidas - m.faturas;
          const apertado = m.menorSaldo < LIMITE_ALERTA_CAIXA;
          return (
            <TableRow key={m.mes}>
              <TableCell className="font-medium">
                <Link
                  href={`/caixa?mes=${m.mes}`}
                  className="underline-offset-2 hover:underline"
                >
                  {formatarCompetencia(m.mes)}
                </Link>
              </TableCell>
              <Valor v={m.entradas} sinal="+" className={COR_TEXTO_RECEITA} />
              <Valor v={m.saidas} sinal="−" className={COR_TEXTO_DESPESA} />
              <Valor v={m.faturas} sinal="−" className={COR_TEXTO_DESPESA} />
              <TableCell
                className={cn(
                  "text-right font-medium tabular-nums",
                  resultado < 0 && "text-destructive",
                )}
              >
                {resultado >= 0 ? "+" : "−"} {formatarBRL(Math.abs(resultado))}
              </TableCell>
              <TableCell
                className={cn(
                  "text-right tabular-nums",
                  m.menorSaldo < 0
                    ? "font-medium text-destructive"
                    : apertado
                      ? "font-medium text-amber-700 dark:text-amber-400"
                      : "text-muted-foreground",
                )}
              >
                {apertado && (
                  <TriangleAlert className="mr-1 inline size-3.5 align-[-2px]" />
                )}
                {formatarBRL(m.menorSaldo)}
              </TableCell>
              <TableCell className="text-right font-medium tabular-nums">
                <span className="inline-flex items-center justify-end gap-3">
                  {/* Barra do saldo no fim; o traço marca o menor saldo do mês. */}
                  <span
                    aria-hidden
                    className="relative hidden h-1.5 w-24 rounded-full bg-foreground/10 md:block"
                  >
                    <span
                      className="absolute inset-y-0 left-0 rounded-full bg-foreground/40"
                      style={{
                        width: `${Math.max(0, Math.min(1, m.saldoFinal / maior)) * 100}%`,
                      }}
                    />
                    <span
                      className={cn(
                        "absolute -inset-y-0.5 w-0.5 rounded-full",
                        apertado ? "bg-amber-500" : "bg-foreground/70",
                      )}
                      style={{
                        left: `${Math.max(0, Math.min(1, m.menorSaldo / maior)) * 100}%`,
                      }}
                    />
                  </span>
                  <span className={cn(m.saldoFinal < 0 && "text-destructive")}>
                    {formatarBRL(m.saldoFinal)}
                  </span>
                </span>
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

function Valor({
  v,
  sinal,
  className,
}: {
  v: number;
  sinal?: "+" | "−";
  className?: string;
}) {
  return (
    <TableCell
      className={cn(
        "text-right tabular-nums",
        v ? className : "text-muted-foreground",
      )}
    >
      {v ? `${sinal ? `${sinal} ` : ""}${formatarBRL(v)}` : "—"}
    </TableCell>
  );
}

const FONTE: Record<FaturaProjetada["fonte"], { rotulo: string; dica: string }> = {
  app: { rotulo: "app", dica: "Soma das compras no app (com as assinaturas)" },
  banco: { rotulo: "banco", dica: "O que falta pagar no banco" },
  projecao: {
    rotulo: "projeção",
    dica: "Projeção no fechamento, com as compras à vista esperadas",
  },
};

/** Popover com a regra do valor de cada fatura. */
function ComoCalcula() {
  return (
    <Popover>
      <PopoverTrigger
        render={
          <button
            type="button"
            className="inline-flex items-center gap-1 rounded-md px-1 text-xs font-normal text-muted-foreground hover:text-foreground"
          />
        }
      >
        <CircleHelp className="size-3.5" />
        Como é calculado?
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 gap-2 text-sm">
        <p className="font-medium">Valor de cada fatura na projeção</p>
        <ul className="flex list-disc flex-col gap-1 pl-4 text-muted-foreground">
          <li>
            Vale o <strong className="text-foreground">maior</strong> entre a
            soma das compras no app (mais as assinaturas do cartão ainda não
            lançadas) e o que falta pagar no banco.
          </li>
          <li>
            Na fatura aberta, se for maior, vale a projeção no fechamento: soma
            as compras à vista esperadas até lá (a média das últimas faturas).
          </li>
          <li>
            Fatura vencida e não paga entra amanhã, se o banco diz que falta
            pagar.
          </li>
        </ul>
      </PopoverContent>
    </Popover>
  );
}

function Faturas({ faturas }: { faturas: FaturaProjetada[] }) {
  if (!faturas.length)
    return (
      <p className="text-sm text-muted-foreground">
        Todas as faturas do período já estão no caixa ou pagas.
      </p>
    );
  const total = faturas.reduce((s, f) => s + f.valor, 0);
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Entra em</TableHead>
          <TableHead>Cartão</TableHead>
          <TableHead>Fonte</TableHead>
          <TableHead className="text-right">Na projeção</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {faturas.map((f) => (
          <TableRow key={`${f.cartaoId}:${f.mes}`}>
            <TableCell className="tabular-nums">
              {formatarData(f.data)}
              {f.atrasada && (
                <span className="ml-1.5 rounded-full bg-destructive/10 px-1.5 py-0.5 text-[11px] font-medium text-destructive">
                  vencida
                </span>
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
            <TableCell>
              <span
                className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground"
                title={FONTE[f.fonte].dica}
              >
                {FONTE[f.fonte].rotulo}
              </span>
            </TableCell>
            <TableCell className="text-right">
              <Tooltip>
                <TooltipTrigger
                  render={
                    <span
                      tabIndex={0}
                      className={cn(
                        "cursor-help font-medium tabular-nums underline decoration-dotted underline-offset-4",
                        COR_TEXTO_DESPESA,
                      )}
                    />
                  }
                >
                  − {formatarBRL(f.valor)}
                </TooltipTrigger>
                <TooltipContent className="grid gap-0.5 text-xs tabular-nums">
                  <Detalhe rotulo="Compras no app" v={f.noApp} />
                  <Detalhe rotulo="Assinaturas a lançar" v={f.assinaturas} />
                  <Detalhe
                    rotulo="Falta pagar no banco"
                    v={f.banco}
                  />
                  {f.aVistaEstimado > 0 && (
                    <Detalhe
                      rotulo="À vista estimado"
                      v={f.aVistaEstimado}
                    />
                  )}
                  <span className="pt-0.5 opacity-80">
                    Vale: {FONTE[f.fonte].dica.toLowerCase()}
                  </span>
                </TooltipContent>
              </Tooltip>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
      <TableFooter>
        <TableRow>
          <TableCell colSpan={3} className="font-medium">
            Total de {faturas.length}{" "}
            {faturas.length === 1 ? "fatura" : "faturas"} estimadas
          </TableCell>
          <TableCell
            className={cn("text-right font-semibold tabular-nums", COR_TEXTO_DESPESA)}
          >
            − {formatarBRL(total)}
          </TableCell>
        </TableRow>
      </TableFooter>
    </Table>
  );
}

function Detalhe({ rotulo, v }: { rotulo: string; v: number | null }) {
  return (
    <span className="flex justify-between gap-4">
      <span>{rotulo}</span>
      <span>{v === null ? "—" : formatarBRL(v)}</span>
    </span>
  );
}
