import { test } from "node:test";
import assert from "node:assert/strict";
import { regraPara } from "./aplicar";

const regras = [
  { termo: "Uber", categoriaId: 1, tipo: "despesa" },
  { termo: "uber eats", categoriaId: 2, tipo: "despesa" },
  { termo: "Salário", categoriaId: 3, tipo: "receita" },
];

test("acha pelo termo, sem acento nem maiúsculas", () => {
  assert.equal(regraPara("UBER *TRIP 1234", "despesa", regras)?.categoriaId, 1);
  assert.equal(
    regraPara("pix salario empresa", "receita", regras)?.categoriaId,
    3,
  );
});

test("o termo mais longo vence", () => {
  assert.equal(
    regraPara("Uber   Eats pedido", "despesa", regras)?.categoriaId,
    2,
  );
});

test("só vale para o mesmo tipo", () => {
  assert.equal(regraPara("estorno uber", "receita", regras), null);
  assert.equal(regraPara("mercado", "despesa", regras), null);
});
