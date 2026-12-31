import "server-only";

import { proximoVencimento } from "../assinaturas/calculo";
import { assinaturasDoUsuario } from "../assinaturas/queries";
import { somarDiasISO } from "../datas";
import { resumoEmprestimo } from "../emprestimos/calculo";
import { emprestimosDoUsuario } from "../emprestimos/queries";
import { faturasParaPagar } from "../notificacoes/alertas";

/** Quantos dias à frente o dashboard olha os vencimentos. */
export const DIAS_VENCIMENTOS = 15;

/** Algo a pagar nos próximos dias, de onde vier (fatura, empréstimo, assinatura). */
export type Vencimento = {
  tipo: "fatura" | "emprestimo" | "assinatura";
  titulo: string;
  detalhe: string;
  data: string; // YYYY-MM-DD
  valor: number;
  href: string;
};

/**
 * Faturas com saldo a pagar (ainda sem o pagamento marcado no caixa), parcelas de
 * empréstimo e assinaturas que vencem até DIAS_VENCIMENTOS dias à frente; faturas
 * e parcelas atrasadas entram também. Por data. Cada fonte que falhar fica de fora.
 */
export async function proximosVencimentos(
  userId: string,
  hoje: string,
): Promise<Vencimento[]> {
  const ate = somarDiasISO(hoje, DIAS_VENCIMENTOS);
  const [faturas, emprestimos, assinaturas] = await Promise.all([
    faturasParaPagar(userId, hoje, {
      antes: DIAS_VENCIMENTOS,
      depois: 31,
    }).catch(() => []),
    emprestimosDoUsuario(userId).catch(() => []),
    assinaturasDoUsuario(userId).catch(() => []),
  ]);

  const itens: Vencimento[] = [
    ...faturas.map((f) => ({
      tipo: "fatura" as const,
      titulo: `Fatura ${f.cartao}`,
      detalhe: "cartão de crédito",
      data: f.vencimento,
      valor: f.saldo,
      href: `/faturas/${f.cartaoId}/${f.mes}`,
    })),
    ...emprestimos.flatMap((e) => {
      const r = resumoEmprestimo({ ...e, taxa: e.taxaPercentual / 100 }, hoje);
      if (r.quitado || !r.proxima || r.proxima > ate) return [];
      return [
        {
          tipo: "emprestimo" as const,
          titulo: e.descricao,
          detalhe: r.proximaBalao
            ? "parcela balão"
            : `parcela ${r.proximaNumero} de ${e.prazo}`,
          data: r.proxima,
          valor: r.proximaBalao ? r.balaoFinal : e.parcela,
          href: "/emprestimos",
        },
      ];
    }),
    ...assinaturas.flatMap((a) => {
      const data = proximoVencimento(a.diaVencimento, hoje);
      if (data > ate) return [];
      return [
        {
          tipo: "assinatura" as const,
          titulo: a.descricao,
          detalhe: a.cartao ? `assinatura · ${a.cartao.nome}` : "assinatura",
          data,
          valor: a.valor,
          href: "/assinaturas",
        },
      ];
    }),
  ];
  return itens.sort(
    (a, b) => a.data.localeCompare(b.data) || b.valor - a.valor,
  );
}
