import "server-only";
import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { assinaturasDoUsuario } from "@/lib/assinaturas/queries";
import {
  caixaDoPeriodo,
  caixaMinimoFuturo,
  saldoNoDia,
} from "@/lib/caixa/queries";
import { periodoDoMes } from "@/lib/caixa/periodo";
import { listarCategorias } from "@/lib/categorias/queries";
import {
  despesasPorCategoria,
  fluxoDoAno,
  pendentesAte,
  totaisDoMes,
} from "@/lib/dashboard/queries";
import { diaValido, hojeISO, lerMes, lerMeses } from "@/lib/datas";
import { emprestimosDoUsuario } from "@/lib/emprestimos/queries";
import { comprasDaFatura, faturasDoAno } from "@/lib/faturas/despezzas";
import {
  listarLancamentosDosMeses,
  listarOrigensDosLancamentos,
} from "@/lib/lancamentos/queries";
import { comprasParceladasDoUsuario } from "@/lib/parceladas/queries";
import { carregarPlano } from "@/lib/planejamento/queries";
import { relatorioMetas } from "@/lib/relatorio/queries";

const INSTRUCOES = `Finanças pessoais do usuário (planejador anual com metas mensais de gasto por categoria). Só leitura.
- Valores em reais (R$), números decimais; datas em YYYY-MM-DD e meses em YYYY-MM, no fuso de São Paulo.
- "Competência" é o mês a que um lançamento se refere (pode diferir do mês da data).
- Lançamentos "sem efeito" ficam fora de todos os totais.
- Sem mês ou ano informado, as ferramentas usam o mês/ano atual.`;

const mes = z
  .string()
  .regex(/^\d{4}-\d{2}$/)
  .describe("Mês no formato YYYY-MM");
const ano = z.number().int().min(2000).max(2100).describe("Ano, ex.: 2026");
const somenteLeitura = { readOnlyHint: true, openWorldHint: false } as const;

const json = (dados: unknown) => ({
  content: [{ type: "text" as const, text: JSON.stringify(dados) }],
});
const anoAtual = () => Number(hojeISO().slice(0, 4));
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
        "Lançamentos (receitas e despesas) de um ou mais meses, com filtros opcionais. Cada um traz categoria, valor, se está pago, forma de pagamento, conta/cartão, parcela e tags.",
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
    async ({ meses, visao, busca, categoria, tipo, pago, limite = 300 }) => {
      const [linhas, origens] = await Promise.all([
        listarLancamentosDosMeses(
          userId,
          lerMeses(meses ?? []),
          visao ?? "competencia",
        ),
        listarOrigensDosLancamentos(userId),
      ]);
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
          (pago === undefined || l.pago === pago),
      );
      return json({
        total: filtradas.length,
        exibidos: Math.min(filtradas.length, limite),
        lancamentos: filtradas.slice(0, limite).map((l) => ({
          id: l.id,
          data: l.data,
          competencia: l.competencia,
          descricao: l.descricao,
          categoria: l.categoriaNome,
          tipo: l.tipo,
          valor: l.valor,
          pago: l.pago,
          semEfeito: l.semEfeito || undefined,
          forma: l.formaPagamento,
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
        "Movimentações do caixa num período, com saldo inicial, se cada uma já foi paga, o saldo de hoje e o dia futuro de caixa mais baixo. Sem datas, o mês atual.",
      inputSchema: z.object({
        de: z.string().optional().describe("Início (YYYY-MM-DD), inclusivo"),
        ate: z.string().optional().describe("Fim (YYYY-MM-DD), inclusivo"),
        por: z
          .enum(["data", "competencia"])
          .optional()
          .describe("Filtrar pela data (padrão) ou pelo mês de competência"),
      }),
      annotations: somenteLeitura,
    },
    async ({ de, ate, por = "data" }) => {
      const hoje = hojeISO();
      const [d, a] = [diaValido(de), diaValido(ate)];
      const periodo =
        d && a
          ? d <= a
            ? { de: d, ate: a }
            : { de: a, ate: d }
          : periodoDoMes(hoje.slice(0, 7));
      const [caixa, saldoHoje] = await Promise.all([
        caixaDoPeriodo(userId, periodo, por),
        saldoNoDia(userId, hoje),
      ]);
      const minimoFuturo = await caixaMinimoFuturo(userId, hoje, saldoHoje);
      return json({
        ...caixa,
        hoje: { data: hoje, saldo: saldoHoje },
        minimoFuturo,
      });
    },
  );

  servidor.registerTool(
    "faturas_dos_cartoes",
    {
      title: "Faturas dos cartões",
      description:
        "Faturas de cada cartão de crédito (do Despezzas) nos meses do ano: valor, fechamento, vencimento e situação.",
      inputSchema: z.object({ ano: ano.optional() }),
      annotations: somenteLeitura,
    },
    async ({ ano }) => json(await faturasDoAno(userId, ano ?? anoAtual())),
  );

  servidor.registerTool(
    "compras_da_fatura",
    {
      title: "Compras de uma fatura",
      description:
        "Compras de uma fatura de cartão (consulta o Despezzas na hora). Use o id do cartão que vem em faturas_dos_cartoes.",
      inputSchema: z.object({
        cartaoId: z.string().describe("Id do cartão no Despezzas"),
        mes: mes.describe("Mês de vencimento da fatura (YYYY-MM)"),
      }),
      annotations: { ...somenteLeitura, openWorldHint: true },
    },
    async ({ cartaoId, mes }) =>
      json(await comprasDaFatura(userId, cartaoId, mes)),
  );

  servidor.registerTool(
    "compras_parceladas",
    {
      title: "Compras parceladas",
      description: "Compras parceladas com as parcelas pagas e as que faltam.",
      annotations: somenteLeitura,
    },
    async () => json(await comprasParceladasDoUsuario(userId)),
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
      description: "Assinaturas e serviços recorrentes.",
      annotations: somenteLeitura,
    },
    async () => json(await assinaturasDoUsuario(userId)),
  );

  return servidor;
}
