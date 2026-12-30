import "server-only";
import { McpServer, requireScopes } from "@modelcontextprotocol/server";
import { z, ZodError } from "zod";
import { ESCOPO_MCP_ESCRITA } from "@/lib/auth";
import { ultimasCobrancas } from "@financas/core/assinaturas/cobrancas";
import { assinaturasDoUsuario } from "@financas/core/assinaturas/queries";
import { definirNomeNaFatura } from "@financas/core/assinaturas/servico";
import {
  alterarMovimentosEmLote,
  excluirMovimentos,
  salvarMovimento,
  salvarTransferencia,
} from "@financas/core/caixa/servico";
import { contasDoCaixaOuVazio } from "@financas/core/caixa/contas";
import {
  caixaDoPeriodo,
  caixaMinimoFuturo,
  movimentosPorIds,
  saldoNoDia,
} from "@financas/core/caixa/queries";
import { periodoDoMes } from "@financas/core/caixa/periodo";
import { listarCategorias } from "@financas/core/categorias/queries";
import {
  despesasPorCategoria,
  fluxoDoAno,
  pendentesAte,
  totaisDoMes,
} from "@financas/core/dashboard/queries";
import { diaValido, hojeISO, lerMes, lerMeses } from "@financas/core/datas";
import { emprestimosDoUsuario } from "@financas/core/emprestimos/queries";
import {
  comprasNoApp,
  resumoDaFatura,
  type CompraNaFatura,
} from "@financas/core/faturas/compras";
import { rotuloParcelas } from "@financas/core/faturas/ciclo";
import { faturasProjetadas, projecaoDaFatura } from "@financas/core/faturas/projecao";
import {
  alterarFaturasDasCompras,
  deslocarParcelas,
  moverParcelas,
} from "@financas/core/faturas/vinculo";
import {
  comprasDaFatura,
  faturasAbertas,
  faturasDoAno,
  faturasRecentes,
} from "@financas/core/faturas/despezzas";
import {
  buscarLancamento,
  listarLancamentosDosMeses,
  listarOrigensDosLancamentos,
} from "@financas/core/lancamentos/queries";
import {
  alterarCategoriaEmLote,
  alterarTagsEmLote,
  alternarPago,
  excluirEmLote,
  excluirLancamento,
  salvarLancamento,
} from "@financas/core/lancamentos/servico";
import { carregarPlano } from "@financas/core/planejamento/queries";
import { projecaoDeSaldo } from "@financas/core/projecao/queries";
import {
  aplicarRegra,
  excluirRegra,
  regrasDoUsuario,
  salvarRegra,
} from "@financas/core/regras/servico";
import { HORIZONTES, type Horizonte } from "@financas/core/projecao/tipos";
import { excluirMetas, salvarMetas } from "@financas/core/planejamento/servico";
import { relatorioMetas } from "@financas/core/relatorio/queries";
import { situacaoDosAlertas } from "@financas/core/notificacoes/situacao";
import type { LancamentoLinha } from "@financas/core/lancamentos/tipos";
import {
  candidatosConciliacaoCaixa,
  conciliarMovimentoCaixa,
  desfazerConciliacaoMovimento,
} from "@financas/core/importacao/caixa";
import { ErroDeUsuario } from "@/lib/resultado";

const INSTRUCOES = `Finanças pessoais do usuário (planejador anual com metas mensais de gasto por categoria).
- As ferramentas de leitura consultam; as de escrita criam e alteram, e excluir_lancamentos, excluir_movimentos_caixa, excluir_metas e excluir_regra_categorizacao apagam (sem desfazer). Antes de gravar, confirme com o usuário o que vai mudar; antes de excluir, sempre.
- Valores em reais (R$), números decimais; datas em YYYY-MM-DD e meses em YYYY-MM, no fuso de São Paulo.
- "Competência" é o mês a que um lançamento se refere (pode diferir do mês da data).
- Lançamentos "sem efeito" ficam fora de todos os totais.
- Sem mês ou ano informado, as ferramentas usam o mês/ano atual.
- Para gravar, use os ids que as ferramentas de leitura devolvem (lançamento, categoria, conta/cartão, movimentação do caixa).`;

const mes = z
  .string()
  .regex(/^\d{4}-\d{2}$/)
  .describe("Mês no formato YYYY-MM");
const ano = z.number().int().min(2000).max(2100).describe("Ano, ex.: 2026");
const dia = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .describe("Data no formato YYYY-MM-DD");
const valor = z.number().positive().describe("Valor em reais, positivo");
const ids = z.array(z.number().int().positive()).min(1).max(500);
const somenteLeitura = { readOnlyHint: true, openWorldHint: false } as const;
const escrita = {
  readOnlyHint: false,
  destructiveHint: false,
  openWorldHint: false,
} as const;
/** Ferramentas que gravam pedem também o escopo de escrita. */
const comEscrita = {
  annotations: escrita,
  scopeChallenge: requireScopes(ESCOPO_MCP_ESCRITA),
};

/**
 * Roda uma escrita e devolve o resultado; erros de validação ou do usuário
 * voltam como erro da ferramenta, com a mensagem, para o modelo corrigir.
 */
async function gravar(fn: () => Promise<unknown>) {
  try {
    return json((await fn()) ?? { ok: true });
  } catch (e) {
    const mensagem =
      e instanceof ErroDeUsuario
        ? e.message
        : e instanceof ZodError
          ? e.issues
              .map((i) => `${i.path.join(".") || "dados"}: ${i.message}`)
              .join("; ")
          : null;
    if (!mensagem) throw e;
    return { ...json({ erro: mensagem }), isError: true };
  }
}

const json = (dados: unknown) => ({
  content: [{ type: "text" as const, text: JSON.stringify(dados) }],
});
/** Erro da ferramenta com a mensagem, para o modelo corrigir a chamada. */
const erro = (mensagem: string) => ({
  ...json({ erro: mensagem }),
  isError: true,
});
const anoAtual = () => Number(hojeISO().slice(0, 4));
/** Link da página de detalhe de uma fatura no app (para o usuário abrir). */
const linkFatura = (cartaoId: string, mes: string) =>
  new URL(
    `/faturas/${cartaoId}/${mes}`,
    process.env.BETTER_AUTH_URL ?? "http://localhost:3000",
  ).href;
const normalizar = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

/** Servidor MCP de um usuário: cada ferramenta lê só os dados dele. */
export function criarServidor(userId: string) {
  const servidor = new McpServer(
    { name: "financas", version: "1.0.0" },
    { instructions: INSTRUCOES },
  );

  servidor.registerTool(
    "resumo_do_mes",
    {
      title: "Resumo do mês",
      description:
        "Totais do mês (receitas, despesas, saldo, pago/pendente), despesas por categoria comparadas com a meta e os próximos lançamentos pendentes.",
      inputSchema: z.object({ mes: mes.optional() }),
      annotations: somenteLeitura,
    },
    async ({ mes }) => {
      const am = lerMes(mes);
      const [totais, despesas, pendentes] = await Promise.all([
        totaisDoMes(userId, am),
        despesasPorCategoria(userId, am),
        pendentesAte(userId, am, 20),
      ]);
      return json({ ano: am.ano, mes: am.mes, totais, despesas, pendentes });
    },
  );

  servidor.registerTool(
    "fluxo_do_ano",
    {
      title: "Receitas e despesas por mês",
      description: "Receitas, despesas e saldo de cada mês do ano.",
      inputSchema: z.object({ ano: ano.optional() }),
      annotations: somenteLeitura,
    },
    async ({ ano }) => json(await fluxoDoAno(userId, ano ?? anoAtual())),
  );

  servidor.registerTool(
    "listar_lancamentos",
    {
      title: "Lançamentos",
      description:
        "Lançamentos (receitas e despesas) de um ou mais meses, com filtros opcionais. Cada um traz categoria, valor, se está pago, forma de pagamento, conta/cartão, parcela e tags. Com origemId (um cartão) e fatura, traz no lugar dos meses as compras dessa fatura do cartão, de qualquer mês (ex.: a parcela de uma compra 10x de fevereiro aparece na fatura de janeiro do ano seguinte), cada uma com naFatura (a parte do valor que cai nela e as parcelas), e somaNaFatura (sem as sem efeito).",
      inputSchema: z.object({
        meses: z
          .array(mes)
          .max(24)
          .optional()
          .describe("Meses a consultar; sem eles, o mês atual"),
        visao: z
          .enum(["competencia", "data"])
          .optional()
          .describe("Filtrar os meses pela competência (padrão) ou pela data"),
        busca: z
          .string()
          .optional()
          .describe("Trecho da descrição (sem diferenciar acentos/maiúsculas)"),
        categoria: z
          .string()
          .optional()
          .describe("Trecho do nome da categoria"),
        tipo: z.enum(["receita", "despesa"]).optional(),
        pago: z.boolean().optional(),
        origemId: z
          .string()
          .regex(/^[0-9a-f-]{36}$/i, "Id de conta ou cartão inválido")
          .optional()
          .describe(
            "Só os da conta ou do cartão (ids em contas_e_cartoes ou no origemId dos lançamentos)",
          ),
        fatura: mes
          .optional()
          .describe(
            "Mês de vencimento da fatura do cartão em origemId: lista as compras dessa fatura (ignora meses e visao)",
          ),
        limite: z
          .number()
          .int()
          .min(1)
          .max(1000)
          .optional()
          .describe("Padrão 300"),
      }),
      annotations: somenteLeitura,
    },
    async ({
      meses,
      visao,
      busca,
      categoria,
      tipo,
      pago,
      origemId,
      fatura,
      limite = 300,
    }) => {
      if (fatura && !origemId)
        return erro("Para filtrar por fatura, informe o cartão em origemId");
      const [daFatura, doMes, origens] = await Promise.all([
        fatura ? comprasNoApp(userId, origemId!, fatura) : null,
        fatura
          ? []
          : listarLancamentosDosMeses(
              userId,
              lerMeses(meses ?? []),
              visao ?? "competencia",
            ),
        listarOrigensDosLancamentos(userId),
      ]);
      if (fatura && origens.find((o) => o.id === origemId)?.tipo === "conta")
        return erro("A fatura é só de cartão; origemId é de uma conta");
      const linhas: (LancamentoLinha & Partial<CompraNaFatura>)[] =
        daFatura ?? doMes;
      const nomeOrigem = new Map(
        origens.map((o) => [o.id, `${o.nome} (${o.tipo})`]),
      );
      const [termo, cat] = [busca, categoria].map((t) =>
        t ? normalizar(t) : null,
      );
      const filtradas = linhas.filter(
        (l) =>
          (!termo || normalizar(l.descricao).includes(termo)) &&
          (!cat || normalizar(l.categoriaNome).includes(cat)) &&
          (!tipo || l.tipo === tipo) &&
          (pago === undefined || l.pago === pago) &&
          (!origemId || l.origemId === origemId),
      );
      return json({
        total: filtradas.length,
        exibidos: Math.min(filtradas.length, limite),
        ...(fatura && {
          fatura,
          somaNaFatura:
            Math.round(
              filtradas
                .filter((l) => !l.semEfeito)
                .reduce((s, l) => s + (l.naFatura?.valor ?? 0), 0) * 100,
            ) / 100,
        }),
        lancamentos: filtradas.slice(0, limite).map((l) => ({
          id: l.id,
          data: l.data,
          competencia: l.competencia,
          descricao: l.descricao,
          categoria: l.categoriaNome,
          categoriaId: l.categoriaId,
          tipo: l.tipo,
          valor: l.valor,
          pago: l.pago,
          semEfeito: l.semEfeito || undefined,
          forma: l.formaPagamento,
          origemId: l.origemId ?? undefined,
          faturas: l.faturas.length ? l.faturas : undefined,
          naFatura: l.naFatura
            ? {
                valor: l.naFatura.valor,
                parcelas: rotuloParcelas(
                  l.naFatura.parcelas,
                  l.naFatura.totalParcelas,
                ),
              }
            : undefined,
          contaOuCartao: l.origemId
            ? (nomeOrigem.get(l.origemId) ?? null)
            : null,
          parcela: l.parcela ? `${l.parcela}/${l.totalParcelas}` : undefined,
          recorrente: l.recorrente || undefined,
          tags: l.tags.length ? l.tags : undefined,
          observacao: l.observacao ?? undefined,
        })),
      });
    },
  );

  servidor.registerTool(
    "listar_categorias",
    {
      title: "Categorias",
      description: "Categorias de receita e despesa do usuário.",
      annotations: somenteLeitura,
    },
    async () => json(await listarCategorias(userId)),
  );

  servidor.registerTool(
    "planejamento_do_ano",
    {
      title: "Metas do ano",
      description:
        "Metas mensais planejadas por categoria (12 valores por categoria).",
      inputSchema: z.object({ ano: ano.optional() }),
      annotations: somenteLeitura,
    },
    async ({ ano }) => {
      const a = ano ?? anoAtual();
      return json({ ano: a, linhas: await carregarPlano(userId, a) });
    },
  );

  servidor.registerTool(
    "relatorio_de_metas",
    {
      title: "Metas × realizado",
      description:
        "Meta e realizado por categoria em cada mês do ano (por competência).",
      inputSchema: z.object({ ano: ano.optional() }),
      annotations: somenteLeitura,
    },
    async ({ ano }) => json(await relatorioMetas(userId, ano ?? anoAtual())),
  );

  servidor.registerTool(
    "fluxo_de_caixa",
    {
      title: "Fluxo de caixa",
      description:
        "Movimentações do caixa num período, com saldo inicial (no total e por conta), a conta de cada uma, se já foi paga, o saldo de hoje e o dia futuro de caixa mais baixo. Com contaId, só aquela conta (saldos dela). Transferências entre contas vêm como uma saída e uma entrada com o mesmo transferencia.id. Sem datas, o mês atual.",
      inputSchema: z.object({
        de: z.string().optional().describe("Início (YYYY-MM-DD), inclusivo"),
        ate: z.string().optional().describe("Fim (YYYY-MM-DD), inclusivo"),
        por: z
          .enum(["data", "competencia"])
          .optional()
          .describe("Filtrar pela data (padrão) ou pelo mês de competência"),
        contaId: z
          .string()
          .max(64)
          .optional()
          .describe("Só esta conta (id de contas_e_cartoes); sem ela, todas"),
      }),
      annotations: somenteLeitura,
    },
    async ({ de, ate, por = "data", contaId }) => {
      const hoje = hojeISO();
      const [d, a] = [diaValido(de), diaValido(ate)];
      const periodo =
        d && a
          ? d <= a
            ? { de: d, ate: a }
            : { de: a, ate: d }
          : periodoDoMes(hoje.slice(0, 7));
      const [caixa, saldoHoje, contas] = await Promise.all([
        caixaDoPeriodo(userId, periodo, por, contaId ?? null),
        saldoNoDia(userId, hoje, contaId),
        contasDoCaixaOuVazio(userId),
      ]);
      const minimoFuturo = await caixaMinimoFuturo(
        userId,
        hoje,
        saldoHoje,
        contaId,
      );
      return json({
        ...caixa,
        contas: Object.fromEntries(contas.map((c) => [c.id, c.nome])),
        hoje: { data: hoje, saldo: saldoHoje },
        minimoFuturo,
      });
    },
  );

  servidor.registerTool(
    "projecao_de_saldo",
    {
      title: "Projeção de saldo",
      description:
        "Projeção do saldo do caixa de hoje até o fim do período (3, 6 ou 12 meses contando o atual; padrão 6): parte do saldo de hoje, soma o que já está lançado no caixa depois de hoje e as faturas dos cartões com vencimento no período que ainda não estão no caixa nem pagas no banco (vale o maior entre a soma no app, com as assinaturas do cartão ainda não lançadas, e o que falta pagar no banco; na fatura aberta, a projeção no fechamento, com as compras à vista esperadas pela média das últimas faturas — fonte projecao e aVistaEstimado). Devolve o menor saldo e o dia, o saldo final, o resumo de cada mês, os dias em que o saldo muda e as faturas previstas com o link de cada uma.",
      inputSchema: z.object({
        meses: z
          .union(
            HORIZONTES.map((n) => z.literal(n)) as [
              z.ZodLiteral<3>,
              z.ZodLiteral<6>,
              z.ZodLiteral<12>,
            ],
          )
          .optional()
          .describe("Quantos meses projetar: 3, 6 ou 12"),
      }),
      annotations: somenteLeitura,
    },
    async ({ meses }) => {
      const p = await projecaoDeSaldo(userId, meses as Horizonte | undefined);
      return json({
        ...p,
        // Só os dias em que o saldo muda (o resto repete o anterior).
        dias: p.dias.filter((d) => d.entradas || d.saidas),
        faturas: p.faturas.map((f) => ({
          ...f,
          link: linkFatura(f.cartaoId, f.mes),
        })),
      });
    },
  );

  servidor.registerTool(
    "alertas",
    {
      title: "Alertas pelo WhatsApp",
      description:
        "Situação dos alertas pelo WhatsApp (só leitura, não manda nada): se o WhatsApp está configurado e quais avisos estão ligados (novas transações, metas estouradas, fatura para pagar, saldo projetado baixo, assinatura cobrada com outro valor), as regras de cada um, o que dispararia hoje com a data em que já foi avisado (avisadaEm/avisadoEm; null se ainda não saiu) e os avisos enviados nos últimos dias (padrão 60). Na chave de fatura, cartaoId:mes; de saldo, baixo|negativo:mês do menor saldo; de meta, categoria:mês; de assinatura, assinaturaId:mês do vencimento:valor cobrado em centavos.",
      inputSchema: z.object({
        dias: z
          .number()
          .int()
          .min(1)
          .max(365)
          .optional()
          .describe("Quantos dias de avisos enviados mostrar (padrão 60)"),
      }),
      annotations: somenteLeitura,
    },
    async ({ dias }) => {
      const s = await situacaoDosAlertas(userId, { dias });
      return json({
        ...s,
        hoje: {
          ...s.hoje,
          faturasParaPagar: s.hoje.faturasParaPagar.map((f) => ({
            ...f,
            link: linkFatura(f.cartaoId, f.mes),
          })),
        },
      });
    },
  );

  servidor.registerTool(
    "faturas_dos_cartoes",
    {
      title: "Faturas dos cartões",
      description:
        "Faturas de cada cartão de crédito (do Despezzas) nos meses do ano: valor, fechamento, vencimento e situação. Em faturasAbertas, a fatura aberta de cada cartão (mês de vencimento), o link da página dela no app e a projecao no fechamento: projetada = atual (o maior entre a soma no app e o valor no banco; fonte diz qual) + assinaturas do cartão a cobrar até o fechamento + aVistaEstimado (a média das compras à vista das 3 faturas anteriores, mediaAVista, na proporção dos diasRestantes do ciclo de diasCiclo).",
      inputSchema: z.object({ ano: ano.optional() }),
      annotations: somenteLeitura,
    },
    async ({ ano }) => {
      const dados = await faturasDoAno(userId, ano ?? anoAtual());
      const [abertas, projecoes] = await Promise.all([
        faturasAbertas(
          userId,
          dados.cartoes.map((c) => c.id),
        ),
        faturasRecentes(userId).then((r) => faturasProjetadas(userId, r)),
      ]);
      return json({
        ...dados,
        faturasAbertas: dados.cartoes.flatMap((c) => {
          const mes = abertas.get(c.id);
          return mes
            ? [
                {
                  cartaoId: c.id,
                  cartao: c.nome,
                  mes,
                  link: linkFatura(c.id, mes),
                  projecao:
                    projecoes[c.id]?.mes === mes ? projecoes[c.id] : null,
                },
              ]
            : [];
        }),
      });
    },
  );

  servidor.registerTool(
    "compras_da_fatura",
    {
      title: "Compras de uma fatura",
      description:
        "Compras de uma fatura de cartão: as do app (lançamentos no cartão com essa fatura; ids para editar) e as do Despezzas (consultado na hora; noApp diz em que fatura do app cada uma está). Em noApp, a soma (sem as sem efeito) e quanto dela é de compras à vista e de parceladas (aVista e parceladas, com valor e quantidade). Sem mes, abre a fatura aberta do cartão. Devolve também o mês da fatura, se é a aberta, o link da página dela no app e, na aberta, a projecao no fechamento (como em faturas_dos_cartoes). Use o id do cartão que vem em faturas_dos_cartoes.",
      inputSchema: z.object({
        cartaoId: z.string().describe("Id do cartão no Despezzas"),
        mes: mes
          .optional()
          .describe(
            "Mês de vencimento da fatura (YYYY-MM); sem ele, a fatura aberta",
          ),
      }),
      annotations: { ...somenteLeitura, openWorldHint: true },
    },
    async ({ cartaoId, mes: pedido }) => {
      const aberta = (await faturasAbertas(userId, [cartaoId])).get(cartaoId);
      const mes = pedido ?? aberta;
      if (!mes)
        return erro(
          "Não há fatura aberta guardada para este cartão; informe mes ou atualize as faturas no app",
        );
      const [app, despezzas, projecao] = await Promise.all([
        comprasNoApp(userId, cartaoId, mes),
        comprasDaFatura(userId, cartaoId, mes).catch((e: unknown) => ({
          erro: e instanceof Error ? e.message : "Falha ao consultar",
        })),
        mes === aberta ? projecaoDaFatura(userId, cartaoId, mes) : null,
      ]);
      const { soma, aVista, parceladas } = resumoDaFatura(app);
      return json({
        fatura: mes,
        aberta: mes === aberta,
        link: linkFatura(cartaoId, mes),
        projecao,
        noApp: {
          soma,
          // A soma dividida entre compras à vista (uma parcela) e parceladas.
          aVista,
          parceladas,
          compras: app.map((l) => ({
            id: l.id,
            data: l.data,
            descricao: l.descricao,
            categoria: l.categoriaNome,
            // Parte da compra nesta fatura (negativa nos créditos) e o valor inteiro.
            valor: l.naFatura.valor,
            valorDaCompra: l.naFatura.totalParcelas > 1 ? l.valor : undefined,
            parcela:
              l.naFatura.totalParcelas > 1
                ? rotuloParcelas(l.naFatura.parcelas, l.naFatura.totalParcelas)
                : undefined,
            semEfeito: l.semEfeito || undefined,
          })),
        },
        despezzas,
      });
    },
  );

  servidor.registerTool(
    "emprestimos",
    {
      title: "Empréstimos",
      description: "Empréstimos e financiamentos do usuário.",
      annotations: somenteLeitura,
    },
    async () => json(await emprestimosDoUsuario(userId)),
  );

  servidor.registerTool(
    "assinaturas",
    {
      title: "Assinaturas",
      description:
        "Assinaturas e serviços recorrentes: valor mensal, dia do vencimento, cartão da cobrança e nomeNaFatura (trecho do título da cobrança no cartão, se informado) e ultimaCobranca: a última cobrança reconhecida no Despezzas (data, vencimento, valor, título no cartão e outroValor quando difere 1% ou mais do cadastrado; null se não reconhecida).",
      annotations: somenteLeitura,
    },
    async () => {
      const [assinaturas, cobrancas] = await Promise.all([
        assinaturasDoUsuario(userId),
        ultimasCobrancas(userId),
      ]);
      return json(
        assinaturas.map((a) => ({
          ...a,
          ultimaCobranca: cobrancas[a.id] ?? null,
        })),
      );
    },
  );

  servidor.registerTool(
    "definir_nome_na_fatura",
    {
      title: "Definir nome na fatura da assinatura",
      description:
        "Define como a cobrança de uma assinatura aparece na fatura do cartão (trecho do título, sem diferenciar acentos e maiúsculas), para o app reconhecê-la na última cobrança e no alerta de assinatura com outro valor. Vazio ou null volta a reconhecer pelo histórico. O título de cada cobrança está em ultimaCobranca.titulo (de assinaturas) ou nas compras da fatura. Use o id de assinaturas. Devolve a assinatura com a última cobrança reconhecida com o nome novo.",
      inputSchema: z.object({
        id: z.number().int().positive().describe("Id da assinatura"),
        nomeNaFatura: z
          .string()
          .nullable()
          .describe("Trecho do título da cobrança no cartão (até 120 letras)"),
      }),
      ...comEscrita,
    },
    async ({ id, nomeNaFatura }) =>
      gravar(async () => {
        await definirNomeNaFatura(userId, id, nomeNaFatura);
        const [assinaturas, cobrancas] = await Promise.all([
          assinaturasDoUsuario(userId),
          ultimasCobrancas(userId),
        ]);
        const a = assinaturas.find((x) => x.id === id);
        return { ...a, ultimaCobranca: cobrancas[id] ?? null };
      }),
  );

  servidor.registerTool(
    "contas_e_cartoes",
    {
      title: "Contas e cartões",
      description:
        "Contas e cartões do Despezzas, com o id para ligar a um lançamento (origemId).",
      annotations: somenteLeitura,
    },
    async () => json(await listarOrigensDosLancamentos(userId)),
  );

  // ---- Escrita (cria, altera e exclui lançamentos) ----

  const formaPagamento = z
    .enum(["a_vista", "cartao"])
    .describe("a_vista (conta, Pix, dinheiro…) ou cartao (cartão de crédito)");
  const origemId = z
    .string()
    .nullable()
    .describe(
      "Id da conta ou do cartão (de contas_e_cartoes); null tira o vínculo",
    );

  servidor.registerTool(
    "criar_lancamento",
    {
      title: "Criar lançamento",
      description:
        "Cria uma receita ou despesa. O tipo vem da categoria. Com recorrente=true e meses, cria uma parcela por mês a partir da data.",
      inputSchema: z.object({
        descricao: z.string().min(1).max(200),
        categoriaId: z.number().int().positive(),
        valor,
        data: dia,
        competencia: mes
          .optional()
          .describe("Mês de referência; sem ele, o mês da data"),
        pago: z
          .boolean()
          .optional()
          .describe("Já pago/recebido? Padrão: false"),
        recorrente: z.boolean().optional(),
        meses: z
          .number()
          .int()
          .min(2)
          .max(120)
          .optional()
          .describe("Parcelas da recorrência"),
        formaPagamento: formaPagamento.optional(),
        origemId: origemId.optional(),
        faturas: z
          .array(mes)
          .max(48)
          .optional()
          .describe(
            "No cartão: meses de vencimento das faturas em que a compra entra. O lançamento fica com o valor inteiro, dividido entre as parcelas como no banco (o total dividido, truncado, em cada uma e a sobra de centavos na 1ª) (compra parcelada no cartão = uma fatura por parcela). Na recorrência, as da 1ª parcela (as seguintes vão para as dos meses seguintes). Sem elas, a sugerida pelo ciclo do cartão, nunca antes da fatura aberta",
          ),
        observacao: z.string().max(500).optional(),
        tags: z.array(z.string()).max(10).optional(),
        semEfeito: z.boolean().optional().describe("Registrar fora dos totais"),
      }),
      ...comEscrita,
    },
    async (a) =>
      gravar(() =>
        salvarLancamento(userId, {
          ...a,
          competencia: a.competencia ?? a.data.slice(0, 7),
          pago: a.pago ?? false,
          recorrente: a.recorrente ?? false,
        }),
      ),
  );

  servidor.registerTool(
    "editar_lancamento",
    {
      title: "Editar lançamento",
      description:
        "Altera um lançamento: só os campos informados mudam. Numa série (parcelas/recorrente), aplicarNaSerie=true aplica também às próximas.",
      inputSchema: z.object({
        id: z.number().int().positive(),
        descricao: z.string().min(1).max(200).optional(),
        categoriaId: z.number().int().positive().optional(),
        valor: valor.optional(),
        data: dia.optional(),
        competencia: mes.optional(),
        pago: z.boolean().optional(),
        formaPagamento: formaPagamento.optional(),
        origemId: origemId.optional(),
        faturas: z
          .array(mes)
          .max(48)
          .optional()
          .describe(
            "No cartão: meses de vencimento das faturas em que a compra entra, com o valor dividido entre as parcelas como no banco (o total dividido, truncado, em cada uma e a sobra de centavos na 1ª) (substitui as atuais; com aplicarNaSerie, as próximas parcelas vão para as dos meses seguintes)",
          ),
        observacao: z.string().max(500).optional(),
        tags: z
          .array(z.string())
          .max(10)
          .optional()
          .describe("Substitui as tags"),
        semEfeito: z.boolean().optional(),
        aplicarNaSerie: z.boolean().optional(),
      }),
      ...comEscrita,
    },
    async ({ id, ...a }) =>
      gravar(async () => {
        const atual = await buscarLancamento(userId, id);
        if (!atual) throw new ErroDeUsuario("Lançamento não encontrado");
        await salvarLancamento(userId, {
          id,
          descricao: a.descricao ?? atual.descricao,
          categoriaId: a.categoriaId ?? atual.categoriaId,
          valor: a.valor ?? atual.valor,
          data: a.data ?? atual.data,
          competencia: a.competencia ?? atual.competencia,
          recorrente: atual.recorrente,
          pago: a.pago ?? atual.pago,
          semEfeito: a.semEfeito,
          formaPagamento: a.formaPagamento,
          origemId: a.origemId,
          faturas: a.faturas,
          observacao: a.observacao ?? atual.observacao ?? "",
          tags: a.tags,
          aplicarNaSerie: a.aplicarNaSerie,
        });
        return buscarLancamento(userId, id);
      }),
  );

  servidor.registerTool(
    "marcar_lancamentos_pagos",
    {
      title: "Marcar lançamentos como pagos",
      description:
        "Marca um ou mais lançamentos como pagos/recebidos (ou não).",
      inputSchema: z.object({ ids, pago: z.boolean() }),
      ...comEscrita,
      annotations: { ...escrita, idempotentHint: true },
    },
    async ({ ids, pago }) =>
      gravar(async () => {
        for (const id of ids) await alternarPago(userId, id, pago);
        return { alterados: ids.length };
      }),
  );

  servidor.registerTool(
    "alterar_categoria_dos_lancamentos",
    {
      title: "Trocar categoria",
      description: "Troca a categoria de vários lançamentos de uma vez.",
      inputSchema: z.object({ ids, categoriaId: z.number().int().positive() }),
      ...comEscrita,
      annotations: { ...escrita, idempotentHint: true },
    },
    async ({ ids, categoriaId }) =>
      gravar(() => alterarCategoriaEmLote(userId, ids, categoriaId)),
  );

  servidor.registerTool(
    "alterar_tags_dos_lancamentos",
    {
      title: "Adicionar ou remover tags",
      description: "Adiciona e/ou remove tags de vários lançamentos.",
      inputSchema: z.object({
        ids,
        adicionar: z.array(z.string()).max(10).optional(),
        remover: z.array(z.string()).max(10).optional(),
      }),
      ...comEscrita,
      annotations: { ...escrita, idempotentHint: true },
    },
    async ({ ids, adicionar, remover }) =>
      gravar(() => alterarTagsEmLote(userId, ids, { adicionar, remover })),
  );

  servidor.registerTool(
    "alterar_faturas_das_compras",
    {
      title: "Alterar faturas das compras",
      description:
        "Troca as faturas do cartão em que compras entram (ex.: compra parcelada no cartão = uma fatura por parcela, ou mudar a compra para outra fatura). O lançamento mantém o valor inteiro, dividido entre as parcelas como no banco (o total dividido, truncado, em cada uma e a sobra de centavos na 1ª). Para cada compra, informe faturas (a fatura de cada parcela, em ordem; um mês pode repetir, como em parcelas antecipadas) ou primeira + parcelas (faturas seguidas). Só compras no cartão com o cartão informado. Devolve a divisão de cada uma.",
      inputSchema: z.object({
        compras: z
          .array(
            z.object({
              id: z.number().int().positive(),
              faturas: z
                .array(mes)
                .min(1)
                .max(48)
                .optional()
                .describe("Meses de vencimento (YYYY-MM)"),
              primeira: mes
                .optional()
                .describe("Fatura da 1ª parcela, no lugar de faturas"),
              parcelas: z
                .number()
                .int()
                .min(1)
                .max(48)
                .optional()
                .describe("Com primeira: quantas faturas seguidas (padrão 1)"),
            }),
          )
          .min(1)
          .max(100),
      }),
      ...comEscrita,
      annotations: { ...escrita, idempotentHint: true },
    },
    async ({ compras }) =>
      gravar(() => alterarFaturasDasCompras(userId, compras)),
  );

  servidor.registerTool(
    "antecipar_parcelas",
    {
      title: "Antecipar parcelas",
      description:
        "Antecipa parcelas de uma compra parcelada no cartão para uma fatura anterior (ex.: as duas últimas para a fatura atual): elas passam a entrar nessa fatura junto com as que já estão lá. Os valores das parcelas não mudam. As parcelas e as faturas de cada uma vêm em listar_lancamentos (faturas, na ordem das parcelas) e em compras_da_fatura. Devolve a fatura de cada parcela.",
      inputSchema: z.object({
        id: z.number().int().positive().describe("Id do lançamento (a compra)"),
        parcelas: z
          .array(z.number().int().positive())
          .min(1)
          .max(48)
          .describe("Números das parcelas (1 = a primeira)"),
        fatura: mes.describe(
          "Mês de vencimento da fatura para onde vão (anterior à de cada parcela)",
        ),
      }),
      ...comEscrita,
      annotations: { ...escrita, idempotentHint: true },
    },
    async (a) =>
      gravar(() => moverParcelas(userId, a, { sentido: "antecipar" })),
  );

  servidor.registerTool(
    "avancar_parcelas",
    {
      title: "Avançar parcelas",
      description:
        "Avança (adia) compras ou parcelas de uma compra no cartão para faturas seguintes (ex.: o banco lançou a compra na fatura do mês seguinte). Com seguintes=false, as parcelas indicadas vão para a fatura informada, juntando-se às que já estão lá. Com seguintes=true, a parcela indicada (a menor de parcelas) e todas as depois dela avançam juntas o número de faturas que separa a fatura atual dela da fatura informada, mantendo o espaçamento. Compra à vista no cartão tem uma parcela só (parcelas=[1]). Para desfazer, use antecipar_parcelas. Os valores das parcelas não mudam. Devolve a fatura de cada parcela.",
      inputSchema: z.object({
        id: z.number().int().positive().describe("Id do lançamento (a compra)"),
        parcelas: z
          .array(z.number().int().positive())
          .min(1)
          .max(48)
          .describe("Números das parcelas (1 = a primeira)"),
        fatura: mes.describe(
          "Mês de vencimento da fatura para onde vão (posterior à de cada parcela)",
        ),
        seguintes: z
          .boolean()
          .default(false)
          .describe("Avançar também todas as parcelas depois da indicada"),
      }),
      ...comEscrita,
      annotations: { ...escrita, idempotentHint: true },
    },
    async ({ seguintes, ...a }) =>
      gravar(() =>
        seguintes
          ? deslocarParcelas(userId, {
              id: a.id,
              aPartirDe: Math.min(...a.parcelas),
              ate: a.fatura,
            })
          : moverParcelas(userId, a, { sentido: "adiar" }),
      ),
  );

  servidor.registerTool(
    "definir_meta",
    {
      title: "Definir meta",
      description:
        "Define a meta mensal de uma categoria nos meses escolhidos do ano (substitui o valor que houver).",
      inputSchema: z.object({
        categoriaId: z.number().int().positive(),
        ano,
        meses: z
          .array(z.number().int().min(1).max(12))
          .min(1)
          .max(12)
          .describe("1 = janeiro … 12 = dezembro"),
        valor: z.number().min(0).describe("Meta em reais"),
      }),
      ...comEscrita,
      annotations: { ...escrita, idempotentHint: true },
    },
    async ({ categoriaId, ano, meses, valor }) =>
      gravar(() => salvarMetas(userId, categoriaId, ano, meses, valor)),
  );

  servidor.registerTool(
    "regras_categorizacao",
    {
      title: "Regras de categorização",
      description:
        'Regras "descrição contém o termo → categoria": valem ao importar do Despezzas, só para lançamentos do mesmo tipo da categoria (sem diferenciar acentos e maiúsculas; com mais de uma, vale a de termo mais longo). Cada uma traz a categoria, o tipo e aTrocar: quantos lançamentos já cadastrados ela pega e estão noutra categoria (aplicar_regra_categorizacao os move).',
      annotations: somenteLeitura,
    },
    async () => json(await regrasDoUsuario(userId)),
  );

  servidor.registerTool(
    "salvar_regra_categorizacao",
    {
      title: "Salvar regra de categorização",
      description:
        'Cria a regra "descrição contém o termo → categoria" ou, se já houver uma com o mesmo termo (sem diferenciar acentos e maiúsculas), troca a categoria dela. Não muda lançamentos já cadastrados (para isso, aplicar_regra_categorizacao). Use o id de listar_categorias.',
      inputSchema: z.object({
        termo: z
          .string()
          .describe('Trecho da descrição, ex.: "uber" (2 a 100 letras)'),
        categoriaId: z.number().int().positive(),
      }),
      ...comEscrita,
    },
    async ({ termo, categoriaId }) =>
      gravar(async () => {
        const r = await salvarRegra(userId, { termo, categoriaId });
        return { ...r, regras: await regrasDoUsuario(userId) };
      }),
  );

  servidor.registerTool(
    "excluir_regra_categorizacao",
    {
      title: "Excluir regra de categorização",
      description:
        "Exclui uma regra de categorização (não dá para desfazer; os lançamentos continuam como estão). Confirme com o usuário antes. Use o id de regras_categorizacao.",
      inputSchema: z.object({ id: z.number().int().positive() }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireScopes(ESCOPO_MCP_ESCRITA),
    },
    async ({ id }) =>
      gravar(async () => {
        await excluirRegra(userId, id);
        return { excluida: id };
      }),
  );

  servidor.registerTool(
    "aplicar_regra_categorizacao",
    {
      title: "Aplicar regra de categorização",
      description:
        "Move para a categoria da regra os lançamentos já cadastrados que ela pega (a regra é a que vale para a descrição) e estão noutra categoria — são os aTrocar de regras_categorizacao. Confirme com o usuário quantos vão mudar antes. Devolve quantos foram alterados.",
      inputSchema: z.object({ id: z.number().int().positive() }),
      ...comEscrita,
    },
    async ({ id }) => gravar(() => aplicarRegra(userId, id)),
  );

  servidor.registerTool(
    "excluir_metas",
    {
      title: "Excluir metas",
      description:
        "Exclui a meta mensal de uma categoria nos meses escolhidos do ano; sem meses, o ano todo (não dá para desfazer). Confirme com o usuário antes. Sem meta, o mês fica sem planejamento (0). Devolve as metas excluídas.",
      inputSchema: z.object({
        categoriaId: z.number().int().positive(),
        ano,
        meses: z
          .array(z.number().int().min(1).max(12))
          .min(1)
          .max(12)
          .optional()
          .describe("1 = janeiro … 12 = dezembro; sem eles, o ano todo"),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireScopes(ESCOPO_MCP_ESCRITA),
    },
    async ({ categoriaId, ano, meses }) =>
      gravar(async () => {
        const excluidas = await excluirMetas(userId, categoriaId, ano, meses);
        if (!excluidas.length)
          throw new ErroDeUsuario("Nenhuma meta nesses meses");
        return { categoriaId, ano, excluidas };
      }),
  );

  servidor.registerTool(
    "registrar_movimento_caixa",
    {
      title: "Registrar no caixa",
      description:
        "Registra uma entrada ou saída no fluxo de caixa, numa conta. Para passar dinheiro de uma conta para outra, use transferir_entre_contas.",
      inputSchema: z.object({
        data: dia,
        descricao: z.string().min(1).max(200),
        tipo: z.enum(["entrada", "saida"]),
        valor,
        contaId: z
          .string()
          .max(64)
          .optional()
          .describe(
            "Conta (id de contas_e_cartoes); sem ela, a mais usada no caixa",
          ),
        competencia: mes.optional().describe("Sem ela, o mês da data"),
        pago: z
          .boolean()
          .optional()
          .describe("Padrão: pago se a data já chegou"),
      }),
      ...comEscrita,
    },
    async (a) =>
      gravar(() =>
        salvarMovimento(userId, { ...a, pago: a.pago ?? a.data <= hojeISO() }),
      ),
  );

  servidor.registerTool(
    "transferir_entre_contas",
    {
      title: "Transferir entre contas",
      description:
        "Transfere dinheiro entre duas contas no fluxo de caixa: lança uma saída na conta de origem e uma entrada na de destino, com a mesma data, valor e competência (ligadas pelo mesmo transferencia.id). Excluir ou alterar uma das duas leva a outra junto.",
      inputSchema: z.object({
        data: dia,
        valor,
        contaOrigem: z
          .string()
          .max(64)
          .describe("Conta de saída (id de contas_e_cartoes)"),
        contaDestino: z
          .string()
          .max(64)
          .describe("Conta de entrada (id de contas_e_cartoes)"),
        descricao: z
          .string()
          .max(200)
          .optional()
          .describe("Padrão: \"Transferência <origem> → <destino>\""),
        competencia: mes.optional().describe("Sem ela, o mês da data"),
        pago: z
          .boolean()
          .optional()
          .describe("Padrão: feita se a data já chegou"),
      }),
      ...comEscrita,
    },
    async (a) =>
      gravar(() =>
        salvarTransferencia(userId, {
          ...a,
          pago: a.pago ?? a.data <= hojeISO(),
        }),
      ),
  );

  servidor.registerTool(
    "alterar_movimentos_caixa",
    {
      title: "Alterar movimentações do caixa",
      description:
        "Altera uma ou mais movimentações do caixa: só os campos informados mudam (ex.: marcar como pagas, trocar data, valor ou conta). Numa transferência, data, descrição, valor, pago e competência mudam nas duas pernas; tipo e conta não mudam.",
      inputSchema: z.object({
        ids,
        tipo: z.enum(["entrada", "saida"]).optional(),
        contaId: z
          .string()
          .max(64)
          .optional()
          .describe("Nova conta (id de contas_e_cartoes)"),
        data: dia.optional(),
        descricao: z.string().min(1).max(200).optional(),
        valor: valor.optional(),
        pago: z.boolean().optional(),
        competencia: mes.optional(),
      }),
      ...comEscrita,
      annotations: { ...escrita, idempotentHint: true },
    },
    async ({ ids, competencia, ...campos }) =>
      gravar(() =>
        alterarMovimentosEmLote(userId, ids, {
          ...campos,
          ...(competencia && { competencia: { mes: competencia } }),
        }),
      ),
  );

  servidor.registerTool(
    "excluir_lancamentos",
    {
      title: "Excluir lançamentos",
      description:
        "Exclui lançamentos de vez (não dá para desfazer). Confirme com o usuário antes. Com incluirProximasDaSerie=true, cada um leva junto as próximas parcelas da série dele. Devolve o que foi excluído.",
      inputSchema: z.object({
        ids: z.array(z.number().int().positive()).min(1).max(100),
        incluirProximasDaSerie: z.boolean().optional(),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireScopes(ESCOPO_MCP_ESCRITA),
    },
    async ({ ids, incluirProximasDaSerie }) =>
      gravar(async () => {
        const achados = (
          await Promise.all(ids.map((id) => buscarLancamento(userId, id)))
        ).filter((l) => l !== null);
        if (!achados.length)
          throw new ErroDeUsuario("Lançamentos não encontrados");
        if (incluirProximasDaSerie) {
          for (const l of achados) {
            // Uma anterior da mesma série pode já ter levado esta junto.
            if (await buscarLancamento(userId, l.id))
              await excluirLancamento(userId, l.id, "proximos");
          }
        } else {
          await excluirEmLote(
            userId,
            achados.map((l) => l.id),
          );
        }
        return {
          excluidos: achados.map((l) => ({
            id: l.id,
            data: l.data,
            descricao: l.descricao,
            valor: l.valor,
            parcela: l.parcela ? `${l.parcela}/${l.totalParcelas}` : undefined,
          })),
          naoEncontrados: ids.filter((id) => !achados.some((l) => l.id === id)),
          ...(incluirProximasDaSerie && {
            observacao:
              "As próximas parcelas da série de cada um também foram excluídas.",
          }),
        };
      }),
  );

  servidor.registerTool(
    "excluir_movimentos_caixa",
    {
      title: "Excluir movimentações do caixa",
      description:
        "Exclui movimentações do fluxo de caixa de vez (não dá para desfazer). Uma transferência sai inteira (a saída e a entrada). Confirme com o usuário antes. Devolve o que foi excluído.",
      inputSchema: z.object({
        ids: z.array(z.number().int().positive()).min(1).max(100),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: false,
      },
      scopeChallenge: requireScopes(ESCOPO_MCP_ESCRITA),
    },
    async ({ ids }) =>
      gravar(async () => {
        const achados = await movimentosPorIds(userId, ids);
        if (!achados.length)
          throw new ErroDeUsuario("Movimentações não encontradas");
        await excluirMovimentos(
          userId,
          achados.map((m) => m.id),
        );
        return {
          excluidos: achados.map((m) => ({
            id: m.id,
            data: m.data,
            descricao: m.descricao,
            tipo: m.tipo,
            valor: m.valor,
            contaId: m.contaId,
            ...(m.transferencia && {
              transferencia: m.transferencia,
              observacao: "A outra perna da transferência também foi excluída.",
            }),
          })),
          naoEncontrados: ids.filter((id) => !achados.some((m) => m.id === id)),
        };
      }),
  );

  servidor.registerTool(
    "candidatos_conciliacao_caixa",
    {
      title: "Candidatos para conciliar movimentação do caixa",
      description:
        "Transações de conta do Despezzas (consultado na hora) que podem ser a mesma movimentação do caixa lançada à mão: mesmo tipo e valor, até o intervalo de dias definido em Configurações (padrão 5) antes ou depois, que ainda não estão no caixa. As mais próximas na data primeiro (dias: positivo = a transação é depois). Use a chave em conciliar_movimento_caixa. Movimentações em fluxo_de_caixa (as de vinculo null são as lançadas à mão).",
      inputSchema: z.object({
        movimentoId: z
          .number()
          .int()
          .positive()
          .describe("Id da movimentação do caixa"),
      }),
      annotations: { ...somenteLeitura, openWorldHint: true },
    },
    async ({ movimentoId }) =>
      gravar(async () => ({
        candidatos: (await candidatosConciliacaoCaixa(userId, movimentoId)).map(
          (c) => ({
            chave: c.chave,
            titulo: c.titulo,
            descricao:
              c.descricao && c.descricao.trim() !== c.titulo.trim()
                ? c.descricao
                : undefined,
            data: c.data,
            dias: c.dias,
            valor: c.valor,
            conta: c.origem ?? undefined,
            pago: c.pago,
          }),
        ),
      })),
  );

  servidor.registerTool(
    "conciliar_movimento_caixa",
    {
      title: "Conciliar movimentação do caixa",
      description:
        "Liga uma movimentação do caixa lançada à mão à transação do Despezzas que é ela (chave vinda de candidatos_conciliacao_caixa): a conciliação do caixa não traz a transação de novo. Descrição, data e valor continuam os da movimentação; se a transação já aconteceu, marca como paga. Desfaça com desfazer_conciliacao_caixa.",
      inputSchema: z.object({
        movimentoId: z
          .number()
          .int()
          .positive()
          .describe("Id da movimentação do caixa"),
        chave: z
          .string()
          .describe("Chave da transação do Despezzas (despezzas:<id>:<data>)"),
      }),
      ...comEscrita,
      annotations: { ...escrita, idempotentHint: false },
    },
    async (a) =>
      gravar(async () => ({
        conciliado: true,
        ...(await conciliarMovimentoCaixa(userId, a)),
      })),
  );

  servidor.registerTool(
    "desfazer_conciliacao_caixa",
    {
      title: "Desfazer conciliação de movimentação do caixa",
      description:
        "Solta o vínculo com o Despezzas de uma movimentação do caixa conciliada (vinculo conciliado em fluxo_de_caixa): ela volta a ser lançada à mão, sem apagar nada. Não vale para as importadas do Despezzas nem para faturas exportadas.",
      inputSchema: z.object({
        movimentoId: z
          .number()
          .int()
          .positive()
          .describe("Id da movimentação do caixa"),
      }),
      ...comEscrita,
      annotations: { ...escrita, idempotentHint: false },
    },
    async ({ movimentoId }) =>
      gravar(async () => {
        await desfazerConciliacaoMovimento(userId, movimentoId);
        return { desfeito: true, movimentoId };
      }),
  );

  return servidor;
}
