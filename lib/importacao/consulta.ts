import { diaValido, hojeISO, lerDia } from "@/lib/datas";
import type { ConsultaImportacao } from "./tipos";

const texto = (v: unknown) => (typeof v === "string" ? v.trim().slice(0, 100) : "");

/**
 * `?dia=` importa um dia; `?busca=&de=&ate=` importa o que tiver o trecho no
 * título/descrição dentro do período (padrão: o ano corrente).
 */
export function lerConsulta(sp: Record<string, string | string[] | undefined | null>): ConsultaImportacao {
  const busca = texto(sp.busca);
  if (!busca) {
    const dia = lerDia(sp.dia);
    return { de: dia, ate: dia, busca: null };
  }
  const ano = hojeISO().slice(0, 4);
  const de = diaValido(sp.de) ?? `${ano}-01-01`;
  const ate = diaValido(sp.ate) ?? `${ano}-12-31`;
  return de <= ate ? { de, ate, busca } : { de: ate, ate: de, busca };
}
