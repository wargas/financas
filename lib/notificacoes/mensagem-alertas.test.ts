import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mensagemFaturasVencendo,
  mensagemSaldoBaixo,
} from "./mensagem-alertas";

const limpar = (s: string) => s.replace(/\u00a0/g, " ");

test("faturas: ordena pelo vencimento e diz quando vence", () => {
  const m = limpar(
    mensagemFaturasVencendo("2026-12-30", [
      {
        cartao: "Nubank",
        mes: "2027-01",
        vencimento: "2027-01-04",
        saldo: 7633.92,
        link: "https://app/f/1",
      },
      {
        cartao: "Inter",
        mes: "2026-12",
        vencimento: "2026-12-30",
        saldo: 10,
        link: null,
      },
      {
        cartao: "Neon",
        mes: "2026-12",
        vencimento: "2026-12-27",
        saldo: 5,
        link: null,
      },
    ]),
  );
  assert.equal(
    m,
    [
      "*3 faturas para pagar*",
      "• *Neon* (dez/2026): R$ 5,00, venceu em 27/12/2026",
      "• *Inter* (dez/2026): R$ 10,00, vence hoje",
      "• *Nubank* (jan/2027): R$ 7.633,92, vence em 5 dias (04/01/2027)",
      "https://app/f/1",
    ].join("\n"),
  );
});

test("saldo: baixo cita o limite; negativo não", () => {
  assert.equal(
    limpar(
      mensagemSaldoBaixo({
        data: "2027-02-14",
        saldo: 850,
        limite: 1000,
        link: null,
      }),
    ),
    "*Saldo projetado baixo*\nO caixa deve chegar a R$ 850,00 em 14/02/2027, abaixo de R$ 1.000,00.",
  );
  assert.ok(
    limpar(
      mensagemSaldoBaixo({
        data: "2027-02-14",
        saldo: -20,
        limite: 1000,
        link: "x",
      }),
    ).startsWith(
      "*Saldo projetado negativo*\nO caixa deve chegar a -R$ 20,00 em 14/02/2027.\nx",
    ),
  );
});
