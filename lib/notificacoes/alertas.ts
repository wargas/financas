import "server-only";

import { and, eq, gte, lte } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  alertaEnviado,
  assinatura,
  caixaMovimento,
  despezzasEspelhoTransacao,
} from "@/lib/db/schema";
import {
  cobrancaDoVencimento,
  valorMudou,
  type Cobranca,
} from "@/lib/assinaturas/cobranca";
import type { DespezzasTransacao } from "@/lib/despezzas";
import { LIMITE_ALERTA_CAIXA } from "@/lib/caixa/tipos";
import { hojeISO, somarDiasISO } from "@/lib/datas";
import { falaDaFatura, origemFatura } from "@/lib/faturas/caixa";
import { faturasRecentes } from "@/lib/faturas/despezzas";
import { projecaoDeSaldo } from "@/lib/projecao/queries";
import {
  mensagemAssinaturasOutroValor,
  mensagemFaturasVencendo,
  mensagemSaldoBaixo,
  type AssinaturaOutroValor,
  type FaturaVencendo,
} from "./mensagem-alertas";
import { linkDoApp } from "./link";
import { avisarMetasEstouradas } from "./metas";
import { configuracaoWhatsapp, enviarTexto } from "./whatsapp";

// Alertas pelo WhatsApp que dependem da data, não de uma ação do usuário: fatura
// perto do vencimento (ou vencida) sem pagar, saldo projetado baixo, assinatura
// cobrada com outro valor e metas estouradas. Rodam no
// worker do espelho a cada rodada; cada alerta sai uma vez (tabela alerta_enviado).

/** Avisa de faturas que vencem daqui a até tantos dias… */
export const DIAS_ANTES = 3;
/** …ou que venceram há até tantos dias sem pagar. */
export const DIAS_DEPOIS = 5;
/** Meses da projeção de saldo olhados para o alerta de saldo baixo. */
export const MESES_SALDO = 3 as const;
/** Só manda entre essas horas (São Paulo), para não acordar ninguém. */
export const HORARIO = { de: 8, ate: 21 };

const horaEmSaoPaulo = () =>
  Number(
    new Intl.DateTimeFormat("en-GB", {
      hour: "numeric",
      hourCycle: "h23",
      timeZone: "America/Sao_Paulo",
    }).format(new Date()),
  );

/**
 * Faturas com saldo a pagar que vencem daqui a até DIAS_ANTES dias ou venceram
 * há até DIAS_DEPOIS, sem o pagamento marcado como pago no caixa.
 */
export async function faturasParaPagar(
  userId: string,
  hoje = hojeISO(),
): Promise<(FaturaVencendo & { cartaoId: string })[]> {
  const de = somarDiasISO(hoje, -DIAS_DEPOIS);
  const ate = somarDiasISO(hoje, DIAS_ANTES);
  const [dados, pagos] = await Promise.all([
    faturasRecentes(userId),
    // Pagamentos de fatura no caixa já marcados como pagos, nas datas olhadas
    // (com folga de um mês para trás e para a frente: o caixa pode ter outra data).
    db
      .select({
        data: caixaMovimento.data,
        descricao: caixaMovimento.descricao,
        origem: caixaMovimento.origem,
      })
      .from(caixaMovimento)
      .where(
        and(
          eq(caixaMovimento.userId, userId),
          eq(caixaMovimento.tipo, "saida"),
          eq(caixaMovimento.pago, true),
          gte(caixaMovimento.data, somarDiasISO(de, -31)),
          lte(caixaMovimento.data, somarDiasISO(ate, 31)),
        ),
      ),
  ]);
  return dados.cartoes.flatMap((cartao) =>
    dados.meses.flatMap(({ mes, faturas }) => {
      const f = faturas[cartao.id];
      if (!f || f.status === "PAID" || f.status === "FUTURE") return [];
      if (!(f.saldo > 0) || f.vencimento < de || f.vencimento > ate) return [];
      const pago = pagos.some(
        (m) =>
          m.origem === origemFatura(cartao.id, mes) ||
          (m.origem === null &&
            m.data.startsWith(f.vencimento.slice(0, 7)) &&
            falaDaFatura(m.descricao, cartao)),
      );
      return pago
        ? []
        : [
            {
              cartao: cartao.nome,
              mes,
              vencimento: f.vencimento,
              saldo: f.saldo,
              link: linkDoApp(`/faturas/${cartao.id}/${mes}`),
              cartaoId: cartao.id,
            },
          ];
    }),
  );
}

/** Histórico olhado para aprender o título da cobrança de cada assinatura. */
const DIAS_HISTORICO_ASSINATURA = 400;

/**
 * Assinaturas cuja cobrança do vencimento atual (no espelho do Despezzas) veio
 * com valor diferente do cadastrado.
 */
export async function assinaturasComOutroValor(
  userId: string,
  hoje = hojeISO(),
): Promise<(AssinaturaOutroValor & { assinaturaId: number; mes: string })[]> {
  const assinaturas = await db
    .select()
    .from(assinatura)
    .where(eq(assinatura.userId, userId));
  if (!assinaturas.length) return [];
  const t = despezzasEspelhoTransacao;
  const linhas = await db
    .select({
      data: t.data,
      titulo: t.titulo,
      cartaoId: t.cartaoId,
      dados: t.dados,
    })
    .from(t)
    .where(
      and(
        eq(t.userId, userId),
        gte(t.data, somarDiasISO(hoje, -DIAS_HISTORICO_ASSINATURA)),
        lte(t.data, hoje),
      ),
    );
  const cobrancas: Cobranca[] = linhas.flatMap((l) => {
    const d = l.dados as DespezzasTransacao;
    return d.is_expense &&
      !d.is_bill_payment &&
      !d.is_previous_balance &&
      !d.is_hidden_duplicate &&
      d.type !== "TRANSFER"
      ? [
          {
            data: l.data,
            titulo: l.titulo,
            valorCentavos: d.amount,
            cartaoId: l.cartaoId,
          },
        ]
      : [];
  });
  return assinaturas.flatMap((a) => {
    const c = cobrancaDoVencimento(a, cobrancas, hoje);
    return c && valorMudou(a.valorCentavos, c.valorCentavos)
      ? [
          {
            assinaturaId: a.id,
            mes: c.vencimento.slice(0, 7),
            descricao: a.descricao,
            cadastrado: a.valorCentavos / 100,
            cobrado: c.valorCentavos / 100,
            data: c.data,
            cartao: a.cartaoNome,
          },
        ]
      : [];
  });
}

/** Reserva o alerta (tipo + chave); false se já foi mandado. */
async function reservar(userId: string, tipo: string, chave: string) {
  const [r] = await db
    .insert(alertaEnviado)
    .ignore()
    .values({ userId, tipo, chave });
  return r.affectedRows > 0;
}

async function liberar(userId: string, tipo: string, chaves: string[]) {
  for (const chave of chaves)
    await db
      .delete(alertaEnviado)
      .where(
        and(
          eq(alertaEnviado.userId, userId),
          eq(alertaEnviado.tipo, tipo),
          eq(alertaEnviado.chave, chave),
        ),
      );
}

/** Manda o texto; se falhar, libera as chaves para tentar na próxima rodada. */
async function mandar(
  config: { token: string; telefone: string },
  userId: string,
  tipo: string,
  chaves: string[],
  texto: string,
) {
  try {
    await enviarTexto(config.token, config.telefone, texto);
  } catch (e) {
    await liberar(userId, tipo, chaves);
    throw e;
  }
}

/**
 * Verifica e manda os alertas ligados do usuário que ainda não saíram. Fora do
 * horário, ou sem WhatsApp configurado, não faz nada. Devolve quantos mandou de
 * cada tipo; erros de envio são lançados para quem chamou registrar.
 */
export async function verificarAlertas(
  userId: string,
  { hora = horaEmSaoPaulo() }: { hora?: number } = {},
) {
  const enviados = { faturas: 0, saldo: 0, metas: 0, assinaturas: 0 };
  if (hora < HORARIO.de || hora >= HORARIO.ate) return enviados;
  const config = await configuracaoWhatsapp(userId);
  if (!config) return enviados;
  const hoje = hojeISO();

  if (config.faturasVencendo) {
    const faturas = await faturasParaPagar(userId, hoje);
    const novas: typeof faturas = [];
    for (const f of faturas)
      if (await reservar(userId, "fatura", `${f.cartaoId}:${f.mes}`))
        novas.push(f);
    if (novas.length) {
      await mandar(
        config,
        userId,
        "fatura",
        novas.map((f) => `${f.cartaoId}:${f.mes}`),
        mensagemFaturasVencendo(hoje, novas),
      );
      enviados.faturas = novas.length;
    }
  }

  if (config.saldoBaixo) {
    const { minimo } = await projecaoDeSaldo(userId, MESES_SALDO);
    if (minimo && minimo.saldo < LIMITE_ALERTA_CAIXA) {
      // Uma vez por mês do menor saldo e nível (baixo ou negativo).
      const chave = `${minimo.saldo < 0 ? "negativo" : "baixo"}:${minimo.data.slice(0, 7)}`;
      if (await reservar(userId, "saldo", chave)) {
        await mandar(
          config,
          userId,
          "saldo",
          [chave],
          mensagemSaldoBaixo({
            ...minimo,
            limite: LIMITE_ALERTA_CAIXA,
            link: linkDoApp("/projecao"),
          }),
        );
        enviados.saldo = 1;
      }
    }
  }
  if (config.assinaturaMudou) {
    // Uma vez por assinatura, mês do vencimento e valor cobrado.
    const chave = (a: { assinaturaId: number; mes: string; cobrado: number }) =>
      `${a.assinaturaId}:${a.mes}:${Math.round(a.cobrado * 100)}`;
    const novas = [];
    for (const a of await assinaturasComOutroValor(userId, hoje))
      if (await reservar(userId, "assinatura", chave(a))) novas.push(a);
    if (novas.length) {
      await mandar(
        config,
        userId,
        "assinatura",
        novas.map(chave),
        mensagemAssinaturasOutroValor(novas, linkDoApp("/assinaturas")),
      );
      enviados.assinaturas = novas.length;
    }
  }

  // Metas estouradas também são verificadas ao gravar um lançamento no app; aqui
  // pegam o que mudou por outros caminhos (importação, espelho, MCP fora de hora).
  if (config.metasEstouradas)
    enviados.metas = await avisarMetasEstouradas(userId);
  return enviados;
}
