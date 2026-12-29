import { test } from "node:test";
import assert from "node:assert/strict";
import { mensagemMetasEstouradas } from "./mensagem-metas";

const link = (mes: string) => `https://app/?mes=${mes}`;
const limpar = (s: string) => s.replace(/\u00a0/g, " ");

test("uma meta: título no singular, valores e link do mês", () => {
  const m = limpar(
    mensagemMetasEstouradas(
      [{ categoria: "Mercado", mes: "2026-12", lancado: 1250, meta: 1000 }],
      link,
    ),
  );
  assert.equal(
    m,
    "*Meta estourada*\n\n_dez/2026_\n• *Mercado*: R$ 1.250,00 de R$ 1.000,00 (125%), R$ 250,00 acima\nhttps://app/?mes=2026-12",
  );
});

test("várias: agrupa por mês e ordena pelo quanto passou", () => {
  const m = limpar(
    mensagemMetasEstouradas(
      [
        { categoria: "Lazer", mes: "2026-12", lancado: 210, meta: 200 },
        { categoria: "Mercado", mes: "2026-12", lancado: 1500, meta: 1000 },
        { categoria: "Saúde", mes: "2026-11", lancado: 300, meta: 100 },
      ],
      link,
    ),
  );
  assert.ok(m.startsWith("*3 metas estouradas*\n\n_nov/2026_"));
  assert.ok(m.indexOf("Mercado") < m.indexOf("Lazer"));
  assert.ok(m.indexOf("Saúde") < m.indexOf("Mercado"));
});
