import { test } from "node:test";
import assert from "node:assert/strict";
import { dividirValor, somarPorFatura } from "./ciclo";

const repetir = (v: number, n: number) => Array<number>(n).fill(v);

test("a sobra inteira vai para a parcela 1", () => {
  assert.deepEqual(dividirValor(72989, 10), [7307, ...repetir(7298, 9)]);
  assert.deepEqual(dividirValor(191042, 3), [63682, 63680, 63680]);
  assert.deepEqual(dividirValor(15386, 3), [5130, 5128, 5128]);
  assert.deepEqual(dividirValor(34999, 3), [11667, 11666, 11666]);
});

test("divisão exata e à vista", () => {
  assert.deepEqual(dividirValor(189000, 6), repetir(31500, 6));
  assert.deepEqual(dividirValor(10000, 1), [10000]);
  assert.deepEqual(dividirValor(10000, 0), []);
});

test("valores negativos (estornos)", () => {
  assert.deepEqual(dividirValor(-1000, 3), [-334, -333, -333]);
});

test("a soma é sempre o total", () => {
  for (const total of [1, 7, 99, 72989, 191042, -1, -1000, -72989])
    for (let n = 1; n <= 24; n++) {
      const partes = dividirValor(total, n);
      assert.equal(partes.length, n);
      assert.equal(
        partes.reduce((s, p) => s + p, 0),
        total,
        `${total} em ${n}x`,
      );
    }
});

test("antecipação: soma por fatura pelo número de cada parcela", () => {
  const faturas = ["2026-12", ...repetir(0, 9).map(() => "2027-01")];
  assert.deepEqual(Object.fromEntries(somarPorFatura(72989, faturas)), {
    "2026-12": 7307,
    "2027-01": 65682,
  });
});

test("rejeita total fora de centavos inteiros", () => {
  assert.throws(() => dividirValor(729.89, 10), RangeError);
});
