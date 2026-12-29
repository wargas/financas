/**
 * Link de uma página do app para as mensagens, se o endereço público dele estiver
 * configurado (APP_URL, ou BETTER_AUTH_URL no app); null em localhost ou sem ele.
 */
export function linkDoApp(caminho: string) {
  const base = process.env.APP_URL || process.env.BETTER_AUTH_URL;
  return base && !/localhost|127\.0\.0\.1/.test(base)
    ? new URL(caminho, base).href
    : null;
}
