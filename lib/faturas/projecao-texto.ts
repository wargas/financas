// Textos da projeção da fatura no fechamento (sem banco, também para o cliente).

import { formatarBRL } from "@/lib/format";
import type { FaturaProjetadaNoFechamento } from "./projecao";

/**
 * A conta inteira numa linha (o que já está na fatura, e de onde, mais o estimado)
 * e o detalhe de cada parte, para a dica ao passar o mouse.
 */
export function descreverProjecao(p: FaturaProjetadaNoFechamento) {
  const partes = [
    `${formatarBRL(p.atual)} ${p.fonte === "banco" ? "no banco" : "no app"}`,
    p.aVistaEstimado > 0 && `${formatarBRL(p.aVistaEstimado)} à vista`,
    p.assinaturas > 0 && `${formatarBRL(p.assinaturas)} assinaturas`,
  ].filter(Boolean);
  const detalhe = [
    `Já na fatura: ${formatarBRL(p.atual)} (${p.fonte === "banco" ? "valor do banco" : "soma no app"})`,
    p.assinaturas > 0 &&
      `Assinaturas até o fechamento: ${formatarBRL(p.assinaturas)}`,
    `Compras à vista: média de ${formatarBRL(p.mediaAVista)} por fatura, ${p.diasRestantes} de ${p.diasCiclo} dias do ciclo pela frente = ${formatarBRL(p.aVistaEstimado)}`,
  ].filter(Boolean);
  return { conta: partes.join(" + "), detalhe: detalhe.join("\n") };
}
