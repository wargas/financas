"use client";

import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatarData } from "@/lib/datas";
import { registrarMovimentos, salvarPlano } from "@/lib/estoque/actions";
import {
  formatarQuantidade,
  lerQuantidade,
  type PlanoEstoque,
  type ProdutoEstoque,
  type TipoMovimentoEstoque,
} from "@/lib/estoque/tipos";
import { cn } from "@/lib/utils";

/**
 * O que o diálogo está fazendo:
 * - compra/apuração: registra no estoque (compra com `plano` vem preenchida e conclui o plano);
 * - plano: cria ou edita uma compra planejada.
 */
export type Registro = {
  tipo: TipoMovimentoEstoque | "plano";
  plano?: PlanoEstoque;
};

const plural = (n: number) => `${n} ${n === 1 ? "produto" : "produtos"}`;

function textosDe({ tipo, plano }: Registro) {
  if (tipo === "plano") {
    return {
      titulo: plano ? "Editar planejamento" : "Planejar compra",
      descricao:
        "Informe o que pretende comprar de cada produto. O que ficar em branco fica fora da lista.",
      rotulo: "Comprar",
      botao: "Salvar",
    };
  }
  if (tipo === "compra") {
    return {
      titulo: plano ? `Comprar: ${plano.nome}` : "Registrar compra",
      descricao: plano
        ? `${plano.itens.some((i) => i.pego) ? "Veio preenchido só com os itens marcados como pegos. " : ""}Confira o que foi comprado de fato e ajuste as quantidades. O planejamento fica marcado como comprado.`
        : "Informe o que comprou de cada produto. O que ficar em branco não muda.",
      rotulo: "Comprado",
      botao: "Registrar",
    };
  }
  return {
    titulo: "Apurar saldo",
    descricao:
      "Conte o que tem em casa de cada produto. A diferença para o saldo anterior é o consumo. O que ficar em branco não é apurado.",
    rotulo: "Tem agora",
    botao: "Apurar",
  };
}

/** Quantidades que já vêm preenchidas: na compra de um plano, só os itens pegos (se houver). */
function itensIniciais({ tipo, plano }: Registro) {
  const itens = plano?.itens ?? [];
  const pegos = itens.filter((i) => i.pego);
  return tipo === "compra" && pegos.length ? pegos : itens;
}

export function RegistrarDialog({
  registro,
  produtos,
  hoje,
  onClose,
}: {
  /** `null` = fechado. */
  registro: Registro | null;
  produtos: ProdutoEstoque[];
  hoje: string;
  onClose: () => void;
}) {
  // Abre já na primeira quantidade (e não na data, que no celular abre o calendário).
  const primeiro = useRef<HTMLInputElement>(null);
  return (
    <Dialog open={registro !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        className="flex max-h-[90svh] flex-col sm:max-w-lg"
        initialFocus={primeiro}
      >
        {registro && (
          <Formulario
            key={`${registro.tipo}-${registro.plano?.id ?? ""}`}
            registro={registro}
            produtos={produtos}
            hoje={hoje}
            onClose={onClose}
            primeiroRef={primeiro}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function Formulario({
  registro,
  produtos,
  hoje,
  onClose,
  primeiroRef,
}: {
  registro: Registro;
  produtos: ProdutoEstoque[];
  hoje: string;
  onClose: () => void;
  primeiroRef: React.Ref<HTMLInputElement>;
}) {
  const { tipo, plano } = registro;
  const textos = textosDe(registro);
  const somaAoSaldo = tipo !== "apuracao"; // compra e plano mostram com quanto vai ficar
  const [data, setData] = useState(hoje);
  const [nome, setNome] = useState(
    plano?.nome ?? `Compra de ${formatarData(hoje).slice(0, 5)}`,
  );
  const [valores, setValores] = useState<Record<number, string>>(() =>
    Object.fromEntries(
      itensIniciais(registro).map((i) => [
        i.produtoId,
        formatarQuantidade(i.quantidade),
      ]),
    ),
  );
  const [pendente, startTransition] = useTransition();

  // Itens do plano primeiro (ordem fixa, calculada uma vez, para a lista não pular ao digitar).
  const [ordem] = useState(() => {
    const noPlano = new Set(plano?.itens.map((i) => i.produtoId));
    return [
      ...produtos.filter((p) => noPlano.has(p.id)),
      ...produtos.filter((p) => !noPlano.has(p.id)),
    ];
  });

  const lidos = ordem.map((p) => ({
    p,
    texto: valores[p.id] ?? "",
    q: lerQuantidade(valores[p.id] ?? ""),
  }));
  const invalidos = lidos.filter(
    (l) => l.texto.trim() && (l.q === null || (somaAoSaldo && l.q <= 0)),
  );
  const itens = lidos.flatMap((l) =>
    l.q !== null && !(somaAoSaldo && l.q <= 0) ? [l] : [],
  );

  function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (invalidos.length)
      return void toast.error(`Quantidade inválida em ${invalidos[0].p.nome}`);
    if (!itens.length)
      return void toast.error("Preencha a quantidade de pelo menos um produto");
    const lista = itens.map((i) => ({ produtoId: i.p.id, quantidade: i.q! }));
    startTransition(async () => {
      if (tipo === "plano") {
        const r = await salvarPlano({ id: plano?.id, nome, itens: lista });
        if (!r.ok) return void toast.error(r.erro);
        toast.success(
          plano
            ? "Planejamento atualizado"
            : `Compra planejada (${plural(lista.length)})`,
        );
      } else {
        const r = await registrarMovimentos({
          tipo,
          data,
          itens: lista,
          planoId: plano?.id,
        });
        if (!r.ok) return void toast.error(r.erro);
        toast.success(
          tipo === "apuracao"
            ? `Saldo apurado (${plural(r.dados.quantos)})`
            : plano
              ? `Compra registrada (${plural(r.dados.quantos)}); planejamento concluído`
              : `Compra registrada (${plural(r.dados.quantos)})`,
        );
      }
      onClose();
    });
  }

  return (
    <form onSubmit={salvar} className="flex min-h-0 flex-col gap-4">
      <DialogHeader>
        <DialogTitle>{textos.titulo}</DialogTitle>
        <DialogDescription>{textos.descricao}</DialogDescription>
      </DialogHeader>
      {tipo === "plano" ? (
        <div className="grid gap-2">
          <Label htmlFor="plano-nome">Nome</Label>
          <Input
            id="plano-nome"
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            required
            maxLength={100}
          />
        </div>
      ) : (
        <div className="grid gap-2">
          <Label htmlFor="estoque-data">Data</Label>
          <Input
            id="estoque-data"
            type="date"
            value={data}
            max={hoje}
            required
            onChange={(e) => setData(e.target.value)}
            className="w-44"
          />
        </div>
      )}
      <ul className="-mx-1 flex min-h-0 flex-col divide-y overflow-y-auto px-1">
        {lidos.map(({ p, texto, q }, i) => {
          const invalido = invalidos.some((x) => x.p.id === p.id);
          // Prévia do efeito: novo saldo (compra/plano) ou consumo desde a última apuração.
          const previa =
            q === null || invalido
              ? null
              : somaAoSaldo
                ? `fica ${formatarQuantidade(p.saldo + q, p.unidade)}`
                : p.saldo - q >= 0
                  ? `consumo ${formatarQuantidade(p.saldo - q, p.unidade)}`
                  : `${formatarQuantidade(q - p.saldo, p.unidade)} a mais que o saldo`;
          return (
            <li key={p.id} className="flex items-center gap-3 py-2">
              <div className="min-w-0 flex-1">
                <label
                  htmlFor={`qtd-${p.id}`}
                  className="block truncate text-sm font-medium"
                >
                  {p.nome}
                </label>
                <p className="text-xs text-muted-foreground">
                  Saldo {formatarQuantidade(p.saldo, p.unidade)}
                  {previa && (
                    <span className="text-foreground"> · {previa}</span>
                  )}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <Input
                  id={`qtd-${p.id}`}
                  ref={i === 0 ? primeiroRef : undefined}
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder={
                    tipo === "apuracao" ? formatarQuantidade(p.saldo) : "0"
                  }
                  aria-label={`${textos.rotulo}: ${p.nome}`}
                  aria-invalid={invalido || undefined}
                  value={texto}
                  onChange={(e) =>
                    setValores((v) => ({ ...v, [p.id]: e.target.value }))
                  }
                  className={cn(
                    "w-24 text-right tabular-nums",
                    invalido && "border-destructive",
                  )}
                />
                <span className="w-8 text-xs text-muted-foreground">
                  {p.unidade}
                </span>
              </div>
            </li>
          );
        })}
      </ul>
      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          onClick={onClose}
          disabled={pendente}
        >
          Cancelar
        </Button>
        <Button type="submit" disabled={pendente || !itens.length}>
          {textos.botao}
          {itens.length > 0 && ` (${itens.length})`}
        </Button>
      </DialogFooter>
    </form>
  );
}
