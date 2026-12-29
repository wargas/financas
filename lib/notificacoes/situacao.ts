import "server-only";

import { desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { alertaEnviado, alertaMeta, categoria } from "@/lib/db/schema";
import { LIMITE_ALERTA_CAIXA } from "@/lib/caixa/tipos";
import { configWhatsapp } from "@/lib/configuracoes/whatsapp";
import { deslocarMes, hojeISO, lerMes, somarDiasISO } from "@/lib/datas";
import { projecaoDeSaldo } from "@/lib/projecao/queries";
import {
  DIAS_ANTES,
  DIAS_DEPOIS,
  HORARIO,
  MESES_SALDO,
  assinaturasComOutroValor,
  faturasParaPagar,
} from "./alertas";
import { estouradasNoMes } from "./metas";

// Situação dos alertas pelo WhatsApp de um usuário, só para leitura (MCP): o que
// está ligado, o que dispararia hoje (e se já foi avisado) e os avisos recentes.
// Não manda nada nem grava nada.

/** Quantos dias de avisos enviados mostrar, no padrão. */
const DIAS_HISTORICO = 60;

export async function situacaoDosAlertas(
  userId: string,
  { dias = DIAS_HISTORICO }: { dias?: number } = {},
) {
  const hoje = hojeISO();
  const atual = lerMes(hoje.slice(0, 7));
  const desde = new Date(`${somarDiasISO(hoje, -dias)}T00:00:00-03:00`);

  const [
    config,
    faturas,
    projecao,
    metas,
    enviados,
    metasEnviadas,
    assinaturas,
  ] = await Promise.all([
    configWhatsapp(userId),
    faturasParaPagar(userId, hoje),
    projecaoDeSaldo(userId, MESES_SALDO),
    Promise.all(
      [deslocarMes(atual, -1), atual].map((am) => estouradasNoMes(userId, am)),
    ).then((r) => r.flat()),
    db
      .select({
        tipo: alertaEnviado.tipo,
        chave: alertaEnviado.chave,
        enviadoEm: alertaEnviado.enviadoEm,
      })
      .from(alertaEnviado)
      .where(eq(alertaEnviado.userId, userId))
      .orderBy(desc(alertaEnviado.enviadoEm)),
    db
      .select({
        categoriaId: alertaMeta.categoriaId,
        categoria: categoria.nome,
        mes: alertaMeta.mes,
        lancado: alertaMeta.lancadoCentavos,
        meta: alertaMeta.metaCentavos,
        enviadoEm: alertaMeta.enviadoEm,
      })
      .from(alertaMeta)
      .innerJoin(categoria, eq(categoria.id, alertaMeta.categoriaId))
      .where(eq(alertaMeta.userId, userId))
      .orderBy(desc(alertaMeta.enviadoEm)),
    assinaturasComOutroValor(userId, hoje),
  ]);

  const avisado = (tipo: string, chave: string) =>
    enviados.find((e) => e.tipo === tipo && e.chave === chave)?.enviadoEm ??
    null;
  const quando = (d: Date | null | undefined) => d?.toISOString() ?? null;

  const { minimo } = projecao;
  const chaveSaldo =
    minimo &&
    `${minimo.saldo < 0 ? "negativo" : "baixo"}:${minimo.data.slice(0, 7)}`;

  return {
    whatsappConfigurado: !!config,
    ligados: {
      novasTransacoes: config?.novasTransacoes ?? false,
      metasEstouradas: config?.metasEstouradas ?? false,
      faturasVencendo: config?.faturasVencendo ?? false,
      saldoBaixo: config?.saldoBaixo ?? false,
      assinaturaMudou: config?.assinaturaMudou ?? false,
    },
    regras: {
      horario: `${HORARIO.de}h às ${HORARIO.ate}h (São Paulo)`,
      faturas: `vencendo em até ${DIAS_ANTES} dias ou vencidas há até ${DIAS_DEPOIS} dias, sem pagamento pago no caixa`,
      saldo: `menor saldo projetado em ${MESES_SALDO} meses abaixo de R$ ${LIMITE_ALERTA_CAIXA}`,
      metas: "lançado acima da meta no mês atual ou no anterior",
      assinaturas:
        "cobrança do último vencimento (no mesmo cartão, até 5 dias antes ou depois) com 1% ou mais de diferença do valor cadastrado; reconhecida pelo nome na fatura da assinatura, pelo título aprendido no histórico ou por palavra em comum com o nome",
    },
    hoje: {
      faturasParaPagar: faturas.map(({ cartaoId, ...f }) => ({
        cartaoId,
        ...f,
        avisadaEm: quando(avisado("fatura", `${cartaoId}:${f.mes}`)),
      })),
      saldo: {
        minimo,
        limite: LIMITE_ALERTA_CAIXA,
        abaixoDoLimite: !!minimo && minimo.saldo < LIMITE_ALERTA_CAIXA,
        avisadoEm:
          minimo && minimo.saldo < LIMITE_ALERTA_CAIXA && chaveSaldo
            ? quando(avisado("saldo", chaveSaldo))
            : null,
      },
      assinaturasComOutroValor: assinaturas.map((a) => ({
        ...a,
        avisadaEm: quando(
          avisado(
            "assinatura",
            `${a.assinaturaId}:${a.mes}:${Math.round(a.cobrado * 100)}`,
          ),
        ),
      })),
      metasEstouradas: metas.map((m) => ({
        ...m,
        avisadaEm: quando(
          metasEnviadas.find(
            (e) => e.categoriaId === m.categoriaId && e.mes.startsWith(m.mes),
          )?.enviadoEm,
        ),
      })),
    },
    enviados: [
      ...enviados
        .filter((e) => e.enviadoEm >= desde)
        .map((e) => ({ tipo: e.tipo, chave: e.chave, enviadoEm: e.enviadoEm })),
      ...metasEnviadas
        .filter((e) => e.enviadoEm >= desde)
        .map((e) => ({
          tipo: "meta",
          chave: `${e.categoria}:${e.mes.slice(0, 7)}`,
          lancado: e.lancado / 100,
          meta: e.meta / 100,
          enviadoEm: e.enviadoEm,
        })),
    ]
      .sort((a, b) => +b.enviadoEm - +a.enviadoEm)
      .map((e) => ({ ...e, enviadoEm: e.enviadoEm.toISOString() })),
  };
}
