import { test } from "node:test";
import assert from "node:assert/strict";
import {
  assinaturaDaCobranca,
  cobrancaDoVencimento,
  tituloAprendido,
  ultimaCobranca,
  valorMudou,
  vencimentoAtual,
  vencimentoMaisPerto,
  type AssinaturaCobrada,
  type Cobranca,
} from "./cobranca";

const streaming: AssinaturaCobrada = {
  descricao: "Streaming de filmes",
  valorCentavos: 4490,
  diaVencimento: 24,
  cartaoId: "c1",
  nomeNaFatura: null,
};
const c = (
  data: string,
  titulo: string,
  valorCentavos: number,
  cartaoId = "c1",
): Cobranca => ({ data, titulo, valorCentavos, cartaoId });

test("vencimento atual: o deste mês quando a janela já começou", () => {
  assert.equal(vencimentoAtual(24, "2026-12-19"), "2026-12-24");
  assert.equal(vencimentoAtual(24, "2026-12-18"), "2026-11-24");
  assert.equal(vencimentoAtual(28, "2027-01-10"), "2026-12-28");
  assert.equal(vencimentoAtual(31, "2026-11-29"), "2026-11-30");
});

test("aprende o título pelas cobranças com o valor exato", () => {
  const hist = [
    c("2026-10-24", "PGTO*XPTO", 4490),
    c("2026-11-25", "PGTO*XPTO", 4490),
    c("2026-11-24", "MERCADO", 4490),
    c("2026-11-24", "PGTO*XPTO", 4490, "outro"),
  ];
  assert.equal(tituloAprendido(streaming, hist), "pgto*xpto");
});

test("acha a cobrança com valor novo pelo título aprendido", () => {
  const hist = [
    c("2026-10-24", "PGTO*XPTO", 4490),
    c("2026-11-24", "PGTO*XPTO", 4490),
    c("2026-12-23", "PGTO*XPTO", 5990),
    c("2026-12-24", "PGTO*XPTO", 20000), // outra compra no mesmo lugar
  ];
  const r = cobrancaDoVencimento(streaming, hist, "2026-12-29");
  assert.equal(r?.valorCentavos, 5990);
  assert.equal(r?.vencimento, "2026-12-24");
});

test("com o valor cadastrado na janela, é essa", () => {
  const hist = [
    c("2026-11-24", "PGTO*XPTO", 4490),
    c("2026-12-22", "PGTO*XPTO", 5000),
    c("2026-12-24", "PGTO*XPTO", 4490),
  ];
  assert.equal(
    cobrancaDoVencimento(streaming, hist, "2026-12-29")?.valorCentavos,
    4490,
  );
});

test("reconhece por palavra do nome e pelo nome na fatura", () => {
  const hist = [c("2026-12-24", "FILMES ONLINE", 4990)];
  assert.equal(
    cobrancaDoVencimento(streaming, hist, "2026-12-29")?.valorCentavos,
    4990,
  );
  const outra = [c("2026-12-24", "ABC*123", 4990)];
  assert.equal(cobrancaDoVencimento(streaming, outra, "2026-12-29"), null);
  assert.equal(
    cobrancaDoVencimento(
      { ...streaming, nomeNaFatura: "abc*" },
      outra,
      "2026-12-29",
    )?.valorCentavos,
    4990,
  );
});

test("ignora outro cartão e fora da janela", () => {
  const hist = [
    c("2026-12-24", "FILMES", 4990, "outro"),
    c("2026-12-10", "FILMES", 4990),
  ];
  assert.equal(cobrancaDoVencimento(streaming, hist, "2026-12-29"), null);
});

test("valor mudou: pelo menos 1% (e 1 centavo)", () => {
  assert.equal(valorMudou(4490, 4490), false);
  assert.equal(valorMudou(4490, 4500), false);
  assert.equal(valorMudou(4490, 4540), true);
  assert.equal(valorMudou(50, 51), true);
});

test("última cobrança: volta aos vencimentos anteriores", () => {
  const hist = [
    c("2026-10-24", "PGTO*XPTO", 4490),
    c("2026-11-25", "PGTO*XPTO", 4990),
  ];
  const r = ultimaCobranca(streaming, hist, "2026-12-29");
  assert.equal(r?.valorCentavos, 4990);
  assert.equal(r?.vencimento, "2026-11-24");
  assert.equal(ultimaCobranca(streaming, hist, "2026-12-29", 0), null);
});

test("vencimento mais perto da data, inclusive na virada do mês", () => {
  assert.equal(vencimentoMaisPerto(24, "2026-12-22"), "2026-12-24");
  assert.equal(vencimentoMaisPerto(2, "2026-12-30"), "2027-01-02");
  assert.equal(vencimentoMaisPerto(30, "2027-01-02"), "2026-12-30");
});

test("de qual assinatura é a cobrança", () => {
  const nuvem: AssinaturaCobrada = {
    descricao: "Nuvem",
    valorCentavos: 990,
    diaVencimento: 2,
    cartaoId: "c1",
    nomeNaFatura: "armazen",
  };
  const hist = [
    c("2026-11-24", "PGTO*XPTO", 4490),
    c("2026-12-23", "PGTO*XPTO", 5990),
    c("2026-12-24", "PGTO*XPTO", 20000),
    c("2026-12-31", "ARMAZENAMENTO", 990),
  ];
  const lista = [streaming, nuvem];
  const r = assinaturaDaCobranca(lista, hist[1], hist);
  assert.equal(r?.assinatura, streaming);
  assert.equal(r?.vencimento, "2026-12-24");
  // Outra compra no mesmo lugar não é a assinatura.
  assert.equal(assinaturaDaCobranca(lista, hist[2], hist), null);
  // Cobrança antes da virada: competência do vencimento de janeiro.
  assert.equal(
    assinaturaDaCobranca(lista, hist[3], hist)?.vencimento,
    "2027-01-02",
  );
  // Fora da janela de qualquer vencimento.
  const longe = c("2026-12-12", "PGTO*XPTO", 4490);
  assert.equal(assinaturaDaCobranca(lista, longe, [...hist, longe]), null);
});
