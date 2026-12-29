import { test } from "node:test";
import assert from "node:assert/strict";
import { projetarFatura } from "./projecao-calculo";

test("soma o atual, as assinaturas e a média à vista dos dias que faltam", () => {
  const r = projetarFatura({
    hoje: "2026-12-13",
    fechamento: "2026-12-28", // ciclo de 30 dias (28/11 a 28/12), faltam 15
    noApp: 100000,
    banco: 90000,
    aVistaAnteriores: [60000, 0, 40000], // fatura sem compra à vista fica fora da média
    assinaturas: 5000,
  });
  assert.equal(r.diasCiclo, 30);
  assert.equal(r.diasRestantes, 15);
  assert.equal(r.mediaAVista, 50000);
  assert.equal(r.aVistaEstimado, 25000);
  assert.equal(r.fonte, "app");
  assert.equal(r.projetada, 100000 + 5000 + 25000);
});

test("usa o banco quando ele já tem mais; no fechamento não estima à vista", () => {
  const r = projetarFatura({
    hoje: "2026-12-28",
    fechamento: "2026-12-28",
    noApp: 100000,
    banco: 120000,
    aVistaAnteriores: [60000],
    assinaturas: 0,
  });
  assert.equal(r.fonte, "banco");
  assert.equal(r.aVistaEstimado, 0);
  assert.equal(r.projetada, 120000);
});

test("sem histórico, só o atual e as assinaturas", () => {
  const r = projetarFatura({
    hoje: "2026-12-01",
    fechamento: "2026-12-22",
    noApp: 0,
    banco: null,
    aVistaAnteriores: [],
    assinaturas: 3990,
  });
  assert.equal(r.projetada, 3990);
});
