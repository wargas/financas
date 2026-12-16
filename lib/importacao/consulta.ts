import { diaValido, hojeISO, somarDiasISO } from "@/lib/datas";
import { ORIGEM_REGEX, type ConsultaImportacao, type TipoOrigem } from "./tipos";

const texto = (v: unknown) => (typeof v === "string" ? v.trim().slice(0, 100) : "");

/** Quantos dias (contando hoje) a importação mostra quando nenhum período é informado. */
export const DIAS_PADRAO = 3;

/** Período padrão: os últimos DIAS_PADRAO dias, até hoje. */
export function periodoPadrao(hoje = hojeISO()) {
  return { de: somarDiasISO(hoje, -(DIAS_PADRAO - 1)), ate: hoje };
}

/**
 * A importação é sempre por período: `?de=&ate=` (padrão: os últimos 3 dias).
 * `?dia=` (links antigos) vira um período de um dia. `?busca=` filtra por trecho do
 * título/descrição, `?tipo=conta|cartao` só por contas ou só por cartões e
 * `?origem=conta:<id>|cartao:<id>` por uma conta ou um cartão.
 */
export function lerConsulta(
  sp: Record<string, string | string[] | undefined | null>,
): ConsultaImportacao {
  const busca = texto(sp.busca) || null;
  const origem = typeof sp.origem === "string" && ORIGEM_REGEX.test(sp.origem) ? sp.origem : null;
  // Com uma conta/cartão escolhido, o tipo é o dele.
  const tipoOrigem: TipoOrigem | null = origem
    ? (origem.split(":")[0] as TipoOrigem)
    : sp.tipo === "conta" || sp.tipo === "cartao"
      ? sp.tipo
      : null;
  const dia = diaValido(sp.dia);
  const padrao = dia ? { de: dia, ate: dia } : periodoPadrao();
  const de = diaValido(sp.de) ?? padrao.de;
  const ate = diaValido(sp.ate) ?? padrao.ate;
  return { busca, origem, tipoOrigem, ...(de <= ate ? { de, ate } : { de: ate, ate: de }) };
}
