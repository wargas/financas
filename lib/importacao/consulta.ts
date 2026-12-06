import { diaValido, hojeISO, lerDia } from "@/lib/datas";
import { ORIGEM_REGEX, type ConsultaImportacao } from "./tipos";

const texto = (v: unknown) => (typeof v === "string" ? v.trim().slice(0, 100) : "");

export type ModoImportacao = "dia" | "periodo";

/**
 * `?dia=` importa um dia; `?de=&ate=` (ou `?busca=`) importa um período (padrão:
 * o ano corrente). Nos dois, `?busca=` filtra por trecho do título/descrição e
 * `?origem=conta:<id>|cartao:<id>` por conta ou cartão.
 */
export function lerConsulta(
  sp: Record<string, string | string[] | undefined | null>,
): ConsultaImportacao & { modo: ModoImportacao } {
  const busca = texto(sp.busca) || null;
  const origem = typeof sp.origem === "string" && ORIGEM_REGEX.test(sp.origem) ? sp.origem : null;
  if (!sp.de && !sp.ate && !busca) {
    const dia = lerDia(sp.dia);
    return { modo: "dia", de: dia, ate: dia, busca: null, origem };
  }
  const ano = hojeISO().slice(0, 4);
  const de = diaValido(sp.de) ?? `${ano}-01-01`;
  const ate = diaValido(sp.ate) ?? `${ano}-12-31`;
  return { modo: "periodo", busca, origem, ...(de <= ate ? { de, ate } : { de: ate, ate: de }) };
}
