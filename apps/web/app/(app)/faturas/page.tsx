import { Suspense } from "react";
import Link from "next/link";
import { CreditCard, ReceiptText } from "lucide-react";
import { BotaoAtualizarFaturas } from "@/components/faturas/botao-atualizar-faturas";
import { EsqueletoPagina } from "@/components/esqueleto-pagina";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { haQuanto } from "@financas/core/contas";
import { formatarCompetencia } from "@financas/core/datas";
import {
  faturasRecentes,
  type CartaoFatura,
  type Fatura,
  type FaturasDoAno,
  type StatusFatura,
} from "@financas/core/faturas/despezzas";
import { MENSAGEM_SEM_CREDENCIAIS } from "@financas/core/despezzas";
import { AvisoSemCredenciais } from "@/components/aviso-sem-credenciais";
import { formatarBRL } from "@financas/core/format";
import { descreverProjecao } from "@financas/core/faturas/projecao-texto";
import {
  faturasProjetadas,
  type FaturaProjetadaNoFechamento,
} from "@financas/core/faturas/projecao";
import {
  cartoesRemovidos,
  type CartaoRemovido,
} from "@financas/core/faturas/removidos";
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

const diaMes = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

export default function FaturasPage() {
  return (
    <Suspense
      fallback={
        <>
          <PageHeader titulo={TITULO} />
          <EsqueletoPagina cards={3} tabela rotulo="Consultando os cartões" />
        </>
      }
    >
      <Conteudo />
    </Suspense>
  );
}

/** A fatura de um cartão num dos meses recentes. */
type FaturaDoMes = { mes: string; fatura: Fatura };

/** Faturas recentes (do que está guardado) e o instante da consulta, base do "há quanto tempo". */
async function consultar(userId: string) {
  const dados = await faturasRecentes(userId);
  const [projecoes, removidos] = await Promise.all([
    faturasProjetadas(userId, dados),
    cartoesRemovidos(userId),
  ]);
  return { dados, projecoes, removidos, agora: Date.now() };
}

async function Conteudo() {
  const user = await requireUser();
  const { dados, projecoes, removidos, agora } = await consultar(user.id);

  return (
    <>
      <PageHeader atualizar titulo={TITULO}>
        <BotaoAtualizarFaturas />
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
          <Cartoes dados={dados} projecoes={projecoes} />
        )}
        {removidos.length > 0 && <CartoesRemovidos removidos={removidos} />}
      </main>
    </>
  );
}

function Cartoes({
  dados,
  projecoes,
}: {
  dados: FaturasDoAno;
  projecoes: Record<string, FaturaProjetadaNoFechamento>;
}) {
  const { cartoes, meses } = dados;
  // Por cartão: a fatura aberta (a primeira "aberta" nos meses recentes) e as
  // fechadas ou atrasadas que ainda têm saldo.
  const porCartao = new Map(
    cartoes.map((c) => {
      const faturas: FaturaDoMes[] = meses.flatMap((m) => {
        const f = m.faturas[c.id];
        return f ? [{ mes: m.mes, fatura: f }] : [];
      });
      return [
        c.id,
        {
          aberta: faturas.find((f) => f.fatura.status === "OPEN") ?? null,
          fechadas: faturas.filter(
            (f) =>
              (f.fatura.status === "CLOSED" || f.fatura.status === "LATE") &&
              f.fatura.saldo > 0,
          ),
        },
      ];
    }),
  );
  const abertas = [...porCartao.values()].flatMap((p) =>
    p.aberta ? [p.aberta] : [],
  );
  const totalAberto = abertas.reduce((s, f) => s + f.fatura.valor, 0);
  const aPagar = [...porCartao.values()].reduce(
    (s, p) =>
      s +
      (p.aberta?.fatura.saldo ?? 0) +
      p.fechadas.reduce((t, f) => t + f.fatura.saldo, 0),
    0,
  );
  // Soma dos limites (cartões sem limite ou sem o dado, como em dados guardados antigos, ficam fora).
  const comLimite = cartoes.filter((c) => !c.ilimitado && c.limite);
  const limiteTotal = comLimite.reduce((s, c) => s + (c.limite ?? 0), 0);
  const disponivelTotal = comLimite.reduce(
    (s, c) => s + (c.disponivel ?? 0),
    0,
  );
  return (
    <>
      <dl className="grid grid-cols-2 gap-2 md:gap-3 lg:grid-cols-3">
        {(
          [
            [
              "Faturas abertas",
              totalAberto,
              `${abertas.length} de ${cartoes.length} ${cartoes.length === 1 ? "cartão" : "cartões"}`,
            ],
            ["A pagar", aPagar, "faturas abertas, fechadas ou atrasadas"],
            [
              "Limite total",
              comLimite.length ? limiteTotal : null,
              comLimite.length
                ? `${formatarBRL(disponivelTotal)} disponível`
                : "use Atualizar para buscar os limites",
            ],
          ] as const
        ).map(([rotulo, valor, dica]) => (
          <div key={rotulo} className="rounded-xl border p-3">
            <dt className="text-xs text-muted-foreground">{rotulo}</dt>
            <dd className="text-base font-semibold tabular-nums md:text-lg">
              {valor == null ? "—" : formatarBRL(valor)}
            </dd>
            <dd className="text-xs text-muted-foreground">{dica}</dd>
          </div>
        ))}
      </dl>

      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {cartoes.map((c) => (
          <li key={c.id}>
            <CardCartao
              cartao={c}
              {...porCartao.get(c.id)!}
              projecao={projecoes[c.id] ?? null}
            />
          </li>
        ))}
      </ul>
    </>
  );
}

/**
 * Um cartão de crédito do Despezzas: logo do banco, ciclo, limite, a fatura em
 * aberto (e as fechadas ainda a pagar) e o botão para ela.
 */
function CardCartao({
  cartao: c,
  aberta,
  fechadas,
  projecao,
}: {
  cartao: CartaoFatura;
  aberta: FaturaDoMes | null;
  fechadas: FaturaDoMes[];
  projecao: FaturaProjetadaNoFechamento | null;
}) {
  return (
    <Card className="h-full gap-4 p-4">
      <div className="flex items-center gap-3">
        {c.logo ? (
          // Logos de bancos vêm de CDNs externos; não vale configurar o next/image para isso.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={c.logo}
            alt=""
            className="size-9 shrink-0 rounded-md bg-muted object-contain p-1"
          />
        ) : (
          <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-muted">
            <CreditCard className="size-4 text-muted-foreground" aria-hidden />
          </span>
        )}
        <div className="min-w-0">
          <h3 className="truncate font-medium">{c.nome}</h3>
          <p className="text-xs text-muted-foreground">
            {c.banco ?? "Manual"} · fecha dia {c.diaFechamento}, vence dia{" "}
            {c.diaVencimento}
          </p>
        </div>
      </div>
      <div className="flex flex-col gap-1">
        <p className="text-xs text-muted-foreground">Limite</p>
        <Limite cartao={c} className="ml-0 w-full items-start" />
      </div>
      <dl className="grid grid-cols-2 gap-2 text-sm">
        <div>
          <dt className="text-xs text-muted-foreground">Fatura em aberto</dt>
          <dd className="text-base font-semibold tabular-nums">
            {aberta ? formatarBRL(aberta.fatura.valor) : "—"}
          </dd>
          {aberta && (
            <dd className="text-xs text-muted-foreground">
              fecha {diaMes(aberta.fatura.fechamento)} · vence{" "}
              {diaMes(aberta.fatura.vencimento)}
            </dd>
          )}
        </div>
        {projecao && <ProjecaoNoFechamento p={projecao} />}
        {fechadas.map((f) => (
          <div key={f.mes}>
            <dt className="text-xs text-muted-foreground">
              {STATUS[f.fatura.status].rotulo} · {formatarCompetencia(f.mes)}
            </dt>
            <dd
              className={cn(
                "font-medium tabular-nums",
                STATUS[f.fatura.status].classe,
              )}
            >
              {formatarBRL(f.fatura.saldo)}
            </dd>
            <dd className="text-xs text-muted-foreground">
              vence {diaMes(f.fatura.vencimento)}
            </dd>
          </div>
        ))}
      </dl>
      <div className="mt-auto">
        {aberta ? (
          <Button
            variant="outline"
            size="sm"
            className="w-full"
            nativeButton={false}
            render={<Link href={`/faturas/${c.id}/${aberta.mes}`} />}
          >
            <ReceiptText /> Fatura aberta · {formatarCompetencia(aberta.mes)}
          </Button>
        ) : (
          <p className="text-center text-xs text-muted-foreground">
            Sem fatura aberta guardada. Use Atualizar para consultar.
          </p>
        )}
      </div>
    </Card>
  );
}

/** Quantas faturas de cada cartão removido mostrar (as mais recentes). */
const FATURAS_DE_REMOVIDO = 4;

/**
 * Cartões que saíram do Despezzas mas têm compras no app: só as faturas somadas
 * pelas compras no app, fora dos totais de cima.
 */
function CartoesRemovidos({ removidos }: { removidos: CartaoRemovido[] }) {
  return (
    <section className="grid gap-3" aria-labelledby="cartoes-removidos">
      <div>
        <h2 id="cartoes-removidos" className="font-medium">
          Cartões removidos do Despezzas
        </h2>
        <p className="text-xs text-muted-foreground">
          Ainda têm compras no app. Os valores são a soma dessas compras, fora
          dos totais acima, da projeção e dos avisos.
        </p>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {removidos.map(({ cartao: c, faturas }) => (
          <li key={c.id}>
            <Card className="h-full gap-3 p-4">
              <div className="flex items-center gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-muted">
                  <CreditCard
                    className="size-4 text-muted-foreground"
                    aria-hidden
                  />
                </span>
                <div className="min-w-0">
                  <h3 className="truncate font-medium">{c.nome}</h3>
                  <p className="text-xs text-muted-foreground">
                    Removido do Despezzas
                    {c.banco && ` · ${c.banco}`}
                    {c.diaFechamento > 0 &&
                      ` · fechava dia ${c.diaFechamento}, vencia dia ${c.diaVencimento}`}
                  </p>
                </div>
              </div>
              <ul className="grid gap-1 text-sm">
                {faturas.slice(0, FATURAS_DE_REMOVIDO).map((f) => (
                  <li key={f.mes}>
                    <Link
                      href={`/faturas/${c.id}/${f.mes}`}
                      className="flex items-baseline justify-between gap-2 rounded-md px-2 py-1 -mx-2 hover:bg-muted"
                    >
                      <span>
                        {formatarCompetencia(f.mes)}
                        <span className="text-xs text-muted-foreground">
                          {" "}
                          · {f.compras} {f.compras === 1 ? "compra" : "compras"}
                        </span>
                      </span>
                      <span className="font-medium tabular-nums">
                        {formatarBRL(f.valor)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
              {faturas.length > FATURAS_DE_REMOVIDO && (
                <p className="text-xs text-muted-foreground">
                  Mais {faturas.length - FATURAS_DE_REMOVIDO} faturas antigas
                  com compras no app.
                </p>
              )}
            </Card>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Quanto a fatura aberta deve fechar: o que já está nela, mais as assinaturas a
 * cobrar e a média das compras à vista nos dias que faltam.
 */
function ProjecaoNoFechamento({ p }: { p: FaturaProjetadaNoFechamento }) {
  const { conta, detalhe } = descreverProjecao(p);
  return (
    <div title={detalhe}>
      <dt className="text-xs text-muted-foreground">Projeção no fechamento</dt>
      <dd className="text-base font-semibold tabular-nums">
        {formatarBRL(p.projetada)}
      </dd>
      <dd className="text-xs text-muted-foreground">{conta}</dd>
    </div>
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
