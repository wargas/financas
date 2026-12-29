import { Suspense } from "react";
import Link from "next/link";
import { CreditCard, ReceiptText } from "lucide-react";
import { BotaoAtualizarFaturas } from "@/components/faturas/botao-atualizar-faturas";
import { NavegacaoAnoFaturas } from "@/components/faturas/navegacao-ano";
import { EsqueletoPagina } from "@/components/esqueleto-pagina";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { haQuanto } from "@/lib/contas";
import { formatarCompetencia, hojeISO } from "@/lib/datas";
import {
  faturasAbertas,
  faturasDoAno,
  type CartaoFatura,
  type Fatura,
  type FaturasDoAno,
  type StatusFatura,
} from "@/lib/faturas/despezzas";
import { MENSAGEM_SEM_CREDENCIAIS } from "@/lib/despezzas";
import { AvisoSemCredenciais } from "@/components/aviso-sem-credenciais";
import { formatarBRL } from "@/lib/format";
import { requireUser } from "@/lib/session";
import { cn } from "@/lib/utils";

const TITULO = "Cartões";

const STATUS: Record<StatusFatura, { rotulo: string; classe: string }> = {
  PAID: { rotulo: "Paga", classe: "text-muted-foreground" },
  OPEN: { rotulo: "Aberta", classe: "text-amber-700 dark:text-amber-400" },
  CLOSED: { rotulo: "Fechada", classe: "text-sky-700 dark:text-sky-400" },
  LATE: { rotulo: "Atrasada", classe: "text-destructive" },
  FUTURE: { rotulo: "Futura", classe: "text-muted-foreground" },
};
/** Status em que ainda há valor a pagar. */
const A_PAGAR: StatusFatura[] = ["OPEN", "CLOSED", "LATE"];

const diaMes = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

export default function FaturasPage({ searchParams }: PageProps<"/faturas">) {
  return (
    <Suspense
      fallback={
        <>
          <PageHeader titulo={TITULO} />
          <EsqueletoPagina cards={4} tabela rotulo="Consultando os cartões" />
        </>
      }
    >
      <Conteudo searchParams={searchParams} />
    </Suspense>
  );
}

function lerAno(valor: unknown, atual: number) {
  const n = Number(valor);
  return Number.isInteger(n) && n >= 2000 && n <= atual + 2 ? n : atual;
}

/** Faturas do ano (do que está guardado) e o instante da consulta, base do "há quanto tempo". */
async function consultar(userId: string, ano: number) {
  const dados = await faturasDoAno(userId, ano);
  const abertas = Object.fromEntries(
    await faturasAbertas(
      userId,
      dados.cartoes.map((c) => c.id),
    ),
  );
  return { dados, abertas, agora: Date.now() };
}

async function Conteudo({
  searchParams,
}: Pick<PageProps<"/faturas">, "searchParams">) {
  const user = await requireUser();
  const hoje = hojeISO();
  const atual = Number(hoje.slice(0, 4));
  const sp = await searchParams;
  const ano = lerAno(sp.ano, atual);
  const { dados, abertas, agora } = await consultar(user.id, ano);

  return (
    <>
      <PageHeader titulo={TITULO}>
        <NavegacaoAnoFaturas ano={ano} maximo={atual + 2} />
        <BotaoAtualizarFaturas ano={ano} />
      </PageHeader>
      <main className="flex flex-1 flex-col gap-4 p-4 md:p-6">
        {dados.erro === MENSAGEM_SEM_CREDENCIAIS && !dados.cartoes.length ? (
          <AvisoSemCredenciais />
        ) : (
          dados.erro && (
            <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {dados.cartoes.length
                ? `Algumas faturas não puderam ser consultadas: ${dados.erro}`
                : `Não foi possível consultar os cartões no Despezzas: ${dados.erro}`}
            </p>
          )
        )}
        {dados.atualizadoEm && (
          <p className="-mb-1 text-xs text-muted-foreground">
            Dados do Despezzas guardados{" "}
            {haQuanto(dados.atualizadoEm, agora).replace(
              /^agora$/,
              "agora há pouco",
            )}
            . Use <strong className="font-medium">Atualizar</strong> para
            consultar de novo.
          </p>
        )}
        {dados.cartoes.length > 0 && (
          <Faturas
            dados={dados}
            abertas={abertas}
            ano={ano}
            mesAtual={hoje.slice(0, 7)}
          />
        )}
      </main>
    </>
  );
}

function Faturas({
  dados,
  abertas,
  ano,
  mesAtual,
}: {
  dados: FaturasDoAno;
  /** Fatura aberta (YYYY-MM) de cada cartão, se guardada. */
  abertas: Record<string, string>;
  ano: number;
  mesAtual: string;
}) {
  const { cartoes, meses } = dados;
  const totalDoMes = (faturas: Record<string, Fatura | null>) =>
    Object.values(faturas).reduce((s, f) => s + (f?.valor ?? 0), 0);
  const totais = meses.map((m) => totalDoMes(m.faturas));
  const totalAno = totais.reduce((s, v) => s + v, 0);
  const mesesComFatura = totais.filter((v) => v > 0).length;
  const todas = meses.flatMap((m) =>
    Object.values(m.faturas).flatMap((f) => (f ? [f] : [])),
  );
  const aPagar = todas
    .filter((f) => A_PAGAR.includes(f.status))
    .reduce((s, f) => s + f.saldo, 0);
  // Soma dos limites (cartões sem limite ou sem o dado, como em dados guardados antigos, ficam fora).
  const comLimite = cartoes.filter((c) => !c.ilimitado && c.limite);
  const limiteTotal = comLimite.reduce((s, c) => s + (c.limite ?? 0), 0);
  const disponivelTotal = comLimite.reduce(
    (s, c) => s + (c.disponivel ?? 0),
    0,
  );
  return (
    <>
      <dl className="grid grid-cols-2 gap-2 md:gap-3 lg:grid-cols-4">
        {[
          [
            "Total no ano",
            totalAno,
            `${cartoes.length} ${cartoes.length === 1 ? "cartão" : "cartões"}`,
          ],
          [
            "Média por mês",
            mesesComFatura ? totalAno / mesesComFatura : 0,
            `${mesesComFatura} ${mesesComFatura === 1 ? "mês" : "meses"} com fatura`,
          ],
          ["A pagar", aPagar, "faturas abertas, fechadas ou atrasadas"],
          [
            "Limite total",
            comLimite.length ? limiteTotal : null,
            comLimite.length
              ? `${formatarBRL(disponivelTotal)} disponível`
              : "use Atualizar para buscar os limites",
          ],
        ].map(([rotulo, valor, dica]) => (
          <div key={rotulo as string} className="rounded-xl border p-3">
            <dt className="text-xs text-muted-foreground">{rotulo}</dt>
            <dd className="text-base font-semibold tabular-nums md:text-lg">
              {valor == null ? "—" : formatarBRL(valor as number)}
            </dd>
            <dd className="text-xs text-muted-foreground">{dica}</dd>
          </div>
        ))}
      </dl>

      <ListaCartoes
        cartoes={cartoes}
        meses={meses}
        ano={ano}
        mesAtual={mesAtual}
        abertas={abertas}
      />
    </>
  );
}

/**
 * Cartões de crédito do Despezzas, um card para cada: ciclo, limite, a fatura do
 * mês, média e total do ano, e o botão para a fatura aberta.
 */
function ListaCartoes({
  cartoes,
  meses,
  ano,
  mesAtual,
  abertas,
}: {
  cartoes: CartaoFatura[];
  meses: FaturasDoAno["meses"];
  ano: number;
  mesAtual: string;
  /** Fatura aberta (YYYY-MM do vencimento) de cada cartão, se guardada. */
  abertas: Record<string, string>;
}) {
  const doAnoAtual = meses.some((m) => m.mes === mesAtual);
  return (
    <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {cartoes.map((c) => {
        const valores = meses.flatMap((m) => {
          const f = m.faturas[c.id];
          return f && f.valor ? [f.valor] : [];
        });
        const total = valores.reduce((s, v) => s + v, 0);
        const media = valores.length ? total / valores.length : 0;
        const atual =
          meses.find((m) => m.mes === mesAtual)?.faturas[c.id] ?? null;
        const status = atual && atual.valor ? STATUS[atual.status] : null;
        const aberta = abertas[c.id];
        return (
          <li key={c.id}>
            <Card className="h-full gap-4 p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="truncate font-medium">{c.nome}</h3>
                  <p className="text-xs text-muted-foreground">
                    {c.banco ?? "Manual"} · fecha dia {c.diaFechamento}, vence
                    dia {c.diaVencimento}
                  </p>
                </div>
                <CreditCard
                  className="size-5 shrink-0 text-muted-foreground"
                  aria-hidden
                />
              </div>
              <div className="flex flex-col gap-1">
                <p className="text-xs text-muted-foreground">Limite</p>
                <Limite cartao={c} className="ml-0 w-full items-start" />
              </div>
              <dl className="grid grid-cols-3 gap-2 text-sm">
                {doAnoAtual && (
                  <div>
                    <dt className="text-xs text-muted-foreground">
                      Fatura do mês
                    </dt>
                    <dd className="font-medium tabular-nums">
                      {atual && atual.valor ? formatarBRL(atual.valor) : "—"}
                    </dd>
                    {status && atual && (
                      <dd className={cn("text-xs", status.classe)}>
                        {status.rotulo} · vence {diaMes(atual.vencimento)}
                      </dd>
                    )}
                  </div>
                )}
                <div>
                  <dt className="text-xs text-muted-foreground">Média {ano}</dt>
                  <dd
                    className="font-medium tabular-nums"
                    title={
                      valores.length
                        ? `${valores.length} ${valores.length === 1 ? "fatura" : "faturas"} no ano`
                        : undefined
                    }
                  >
                    {valores.length ? formatarBRL(media) : "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Total {ano}</dt>
                  <dd className="font-semibold tabular-nums">
                    {total ? formatarBRL(total) : "—"}
                  </dd>
                </div>
              </dl>
              <div className="mt-auto">
                {aberta ? (
                  <Button
                    variant="outline"
                    size="sm"
                    className="w-full"
                    nativeButton={false}
                    render={<Link href={`/faturas/${c.id}/${aberta}`} />}
                  >
                    <ReceiptText /> Fatura aberta ·{" "}
                    {formatarCompetencia(aberta)}
                  </Button>
                ) : (
                  <p className="text-center text-xs text-muted-foreground">
                    Sem fatura aberta guardada. Use Atualizar para consultar.
                  </p>
                )}
              </div>
            </Card>
          </li>
        );
      })}
    </ul>
  );
}

/** Limite do cartão, o disponível e uma barra com a parte já usada. */
function Limite({
  cartao: c,
  className,
}: {
  cartao: CartaoFatura;
  className?: string;
}) {
  if (c.ilimitado)
    return <span className="text-muted-foreground">Sem limite</span>;
  if (!c.limite) return <span className="text-muted-foreground">—</span>;
  const disponivel = c.disponivel ?? null;
  const usado =
    disponivel == null
      ? null
      : Math.min(Math.max((c.limite - disponivel) / c.limite, 0), 1);
  return (
    <span
      className={cn(
        "ml-auto inline-flex w-36 flex-col items-end gap-1",
        className,
      )}
      title={
        usado == null
          ? undefined
          : `${Math.round(usado * 100)}% do limite usado`
      }
    >
      <span className="tabular-nums">{formatarBRL(c.limite)}</span>
      {disponivel != null && (
        <>
          <span
            className="h-1 w-full overflow-hidden rounded-full bg-muted"
            role="meter"
            aria-label="Limite usado"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round((usado ?? 0) * 100)}
          >
            <span
              className="block h-full rounded-full bg-foreground/70"
              style={{ width: `${(usado ?? 0) * 100}%` }}
            />
          </span>
          <span className="text-xs text-muted-foreground tabular-nums">
            {formatarBRL(disponivel)} disponível
          </span>
        </>
      )}
    </span>
  );
}
