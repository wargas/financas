"use client";

import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  ChartContainer,
  ChartTooltip,
  type ChartConfig,
} from "@/components/ui/chart";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  chaveMes,
  deslocarMes,
  formatarCompetencia,
  lerMes,
} from "@/lib/datas";
import { formatarBRL, formatarBRLCompacto } from "@/lib/format";
import type { Parcela } from "@/lib/parceladas/calculo";
import type { CompraParcelada } from "@/lib/parceladas/tipos";

// Uma grandeza só (valor no cartão): o mesmo azul do relatório do cartão.
const config = {
  total: { label: "Parcelas", theme: { light: "#257de0", dark: "#338ced" } },
} satisfies ChartConfig;

/** No tooltip, as maiores compras do mês; o resto vira "outras". */
const MAX_NO_TOOLTIP = 6;

type ItemMes = {
  descricao: string;
  numero: number;
  quantidade: number;
  valor: number;
};
type PontoMes = {
  mes: string;
  rotulo: string;
  total: number;
  itens: ItemMes[];
};

const rotuloCurto = (mes: string) => {
  const [nome, ano] = formatarCompetencia(mes).split("/");
  return `${nome}/${ano.slice(2)}`;
};

/** Soma das parcelas na fatura de cada mês, do mês atual até a última parcela. */
export function ParcelasPorMes({
  compras,
  mesAtual,
}: {
  compras: { c: CompraParcelada; parcelas: Parcela[] }[];
  mesAtual: string;
}) {
  const celular = useIsMobile();
  const porMes = new Map<string, ItemMes[]>();
  for (const { c, parcelas } of compras)
    for (const p of parcelas) {
      if (p.mes < mesAtual) continue;
      const lista = porMes.get(p.mes) ?? [];
      lista.push({
        descricao: c.descricao,
        numero: p.numero,
        quantidade: c.quantidade,
        valor: c.valorParcela,
      });
      porMes.set(p.mes, lista);
    }
  const ultimo = [...porMes.keys()].sort().at(-1);

  const pontos: PontoMes[] = [];
  if (ultimo)
    for (
      let am = lerMes(mesAtual);
      chaveMes(am) <= ultimo;
      am = deslocarMes(am, 1)
    ) {
      const mes = chaveMes(am);
      const itens = (porMes.get(mes) ?? []).sort(
        (a, b) => b.valor - a.valor || a.descricao.localeCompare(b.descricao),
      );
      pontos.push({
        mes,
        rotulo: rotuloCurto(mes),
        total: itens.reduce((s, i) => s + i.valor, 0),
        itens,
      });
    }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Parcelas por mês</CardTitle>
        <CardDescription>
          {pontos.length
            ? `Soma das parcelas na fatura de cada mês, de ${formatarCompetencia(mesAtual)} a ${formatarCompetencia(ultimo!)}.`
            : "Nenhuma parcela deste mês em diante."}
        </CardDescription>
      </CardHeader>
      {pontos.length > 0 && (
        <CardContent className="grid gap-6">
          <ChartContainer
            key={pontos.map((p) => `${p.mes}:${p.total}`).join()}
            config={config}
            className="aspect-auto h-64 w-full"
          >
            <BarChart
              data={pontos}
              margin={{ left: 4, right: 12, top: 8 }}
              barCategoryGap="22%"
            >
              <CartesianGrid vertical={false} />
              <XAxis
                dataKey="rotulo"
                tickLine={false}
                axisLine={false}
                tickMargin={8}
                interval="preserveStartEnd"
                minTickGap={celular ? 8 : 4}
              />
              <YAxis
                tickLine={false}
                axisLine={false}
                width={76}
                tickFormatter={(v: number) => formatarBRLCompacto(v)}
              />
              <ChartTooltip
                cursor={{ fill: "var(--muted)", opacity: 0.6 }}
                content={({ active, payload }) => {
                  const p = active
                    ? (payload?.[0]?.payload as PontoMes | undefined)
                    : null;
                  if (!p) return null;
                  const visiveis = p.itens.slice(0, MAX_NO_TOOLTIP);
                  const resto = p.itens.slice(MAX_NO_TOOLTIP);
                  return (
                    <div className="grid min-w-48 gap-1 rounded-lg border bg-background px-2.5 py-1.5 text-xs shadow-xl">
                      <div className="flex justify-between gap-4 font-medium tabular-nums">
                        <span>{formatarCompetencia(p.mes)}</span>
                        <span>{formatarBRL(p.total)}</span>
                      </div>
                      {visiveis.map((i) => (
                        <div
                          key={`${i.descricao}:${i.numero}`}
                          className="flex justify-between gap-4 tabular-nums"
                        >
                          <span className="max-w-44 truncate text-muted-foreground">
                            {i.descricao} {i.numero}/{i.quantidade}
                          </span>
                          <span>{formatarBRL(i.valor)}</span>
                        </div>
                      ))}
                      {resto.length > 0 && (
                        <div className="flex justify-between gap-4 tabular-nums">
                          <span className="text-muted-foreground">
                            +{resto.length}{" "}
                            {resto.length === 1 ? "outra" : "outras"}
                          </span>
                          <span>
                            {formatarBRL(
                              resto.reduce((s, i) => s + i.valor, 0),
                            )}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                }}
              />
              <Bar
                dataKey="total"
                fill="var(--color-total)"
                radius={[4, 4, 0, 0]}
                maxBarSize={40}
                isAnimationActive={false}
              />
            </BarChart>
          </ChartContainer>

          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Mês</TableHead>
                <TableHead className="text-right">Parcelas</TableHead>
                <TableHead className="text-right">Total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pontos.map((p) => (
                <TableRow key={p.mes}>
                  <TableCell className="tabular-nums">
                    {formatarCompetencia(p.mes)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {p.itens.length || "—"}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatarBRL(p.total)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      )}
    </Card>
  );
}
