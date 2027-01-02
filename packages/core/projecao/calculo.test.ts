import { test } from "node:test";
import assert from "node:assert/strict";
import { projetarSaldo, valorDaFatura } from "./calculo";

test("soma os eventos dia a dia e acha o menor saldo", () => {
  const r = projetarSaldo({
    hoje: "2026-12-30",
    ate: "2027-01-31",
    saldoHoje: 1000,
    eventos: [
      { data: "2027-01-05", valor: 300000, fatura: false },
      { data: "2027-01-10", valor: -350000, fatura: true },
      { data: "2027-01-20", valor: -5050, fatura: false },
      { data: "2027-01-02", valor: -20000, fatura: false },
    ],
  });
  assert.equal(r.dias[0].dia, "2026-12-30");
  assert.equal(r.dias.at(-1)!.dia, "2027-01-31");
  assert.equal(r.dias.length, 33);
  assert.deepEqual(r.minimo, { data: "2027-01-20", saldo: 249.5 });
  assert.equal(r.saldoFinal, 249.5);
  assert.deepEqual(r.porMes, [
    {
      mes: "2026-12",
      entradas: 0,
      saidas: 0,
      faturas: 0,
      saldoFinal: 1000,
      menorSaldo: 1000,
    },
    {
      mes: "2027-01",
      entradas: 3000,
      saidas: 250.5,
      faturas: 3500,
      saldoFinal: 249.5,
      menorSaldo: 249.5,
    },
  ]);
  // Até o mínimo (dia 20), da maior para a menor saída.
  assert.deepEqual(
    r.maioresSaidas.map((s) => [s.data, s.valor, s.fatura]),
    [
      ["2027-01-10", 3500, true],
      ["2027-01-02", 200, false],
      ["2027-01-20", 50.5, false],
    ],
  );
});

test("ignora eventos de hoje para trás e depois do fim", () => {
  const r = projetarSaldo({
    hoje: "2027-01-10",
    ate: "2027-01-12",
    saldoHoje: 50,
    eventos: [
      { data: "2027-01-10", valor: -1000, fatura: false },
      { data: "2027-01-01", valor: -1000, fatura: false },
      { data: "2027-01-13", valor: -1000, fatura: false },
    ],
  });
  assert.equal(r.minimo, null);
  assert.equal(r.saldoFinal, 50);
  assert.deepEqual(
    r.dias.map((d) => d.saldo),
    [50, 50, 50],
  );
});

test("fatura vale o maior entre o app e o banco", () => {
  assert.deepEqual(valorDaFatura(100, 150), { valor: 150, fonte: "banco" });
  assert.deepEqual(valorDaFatura(200, 150), { valor: 200, fonte: "app" });
  assert.deepEqual(valorDaFatura(80, null), { valor: 80, fonte: "app" });
});
