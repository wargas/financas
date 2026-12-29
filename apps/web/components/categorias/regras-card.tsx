"use client";

import { useState, useTransition } from "react";
import { ArrowRight, Loader2, Plus, Trash2, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { OpcaoCategoria } from "@financas/core/categorias/tipos";
import { aplicarRegra, excluirRegra, salvarRegra } from "@/lib/regras/actions";
import { TERMO_MAX, type RegraCategoria } from "@financas/core/regras/tipos";

/**
 * Regras "descrição contém → categoria": valem na importação do Despezzas e podem
 * ser aplicadas aos lançamentos que já existem.
 */
export function RegrasCard({
  regras,
  categorias,
}: {
  regras: RegraCategoria[];
  categorias: OpcaoCategoria[];
}) {
  const [termo, setTermo] = useState("");
  const [categoriaId, setCategoriaId] = useState<string | null>(null);
  const [salvando, startSalvar] = useTransition();
  const [aplicando, setAplicando] = useState<RegraCategoria | null>(null);
  const itens = Object.fromEntries(
    categorias.map((c) => [String(c.id), c.nome]),
  );
  const grupos = (["despesa", "receita"] as const)
    .map((tipo) => ({
      tipo,
      categorias: categorias.filter((c) => c.tipo === tipo),
    }))
    .filter((g) => g.categorias.length);

  function adicionar(e: React.FormEvent) {
    e.preventDefault();
    if (!categoriaId) return void toast.error("Escolha a categoria");
    startSalvar(async () => {
      const r = await salvarRegra({ termo, categoriaId: Number(categoriaId) });
      if (!r.ok) return void toast.error(r.erro);
      toast.success(
        r.dados.acao === "criada" ? "Regra criada" : "Regra atualizada",
      );
      setTermo("");
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Regras de categorização</CardTitle>
        <CardDescription>
          Quando a descrição contém o termo, o lançamento vai para a categoria.
          Vale ao importar do Despezzas, só para lançamentos do mesmo tipo da
          categoria. Sem diferenciar acentos e maiúsculas; se mais de uma regra
          combinar, vale a de termo mais longo.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <form
          onSubmit={adicionar}
          className="flex flex-col gap-2 sm:flex-row sm:items-center"
        >
          <Input
            value={termo}
            onChange={(e) => setTermo(e.target.value)}
            placeholder="A descrição contém… (ex.: uber)"
            maxLength={TERMO_MAX}
            aria-label="Termo"
            className="sm:max-w-64"
          />
          <ArrowRight
            className="hidden size-4 shrink-0 text-muted-foreground sm:block"
            aria-hidden
          />
          <Select
            items={itens}
            value={categoriaId}
            onValueChange={(v) => setCategoriaId(v as string | null)}
          >
            <SelectTrigger className="sm:w-56" aria-label="Categoria">
              <SelectValue placeholder="Categoria" />
            </SelectTrigger>
            <SelectContent>
              {grupos.map((g) => (
                <SelectGroup key={g.tipo}>
                  <SelectLabel>
                    {g.tipo === "despesa" ? "Despesas" : "Receitas"}
                  </SelectLabel>
                  {g.categorias.map((c) => (
                    <SelectItem key={c.id} value={String(c.id)}>
                      {c.nome}
                    </SelectItem>
                  ))}
                </SelectGroup>
              ))}
            </SelectContent>
          </Select>
          <Button type="submit" disabled={salvando || !termo.trim()}>
            {salvando ? <Loader2 className="animate-spin" /> : <Plus />}
            Adicionar
          </Button>
        </form>

        {regras.length ? (
          <ul className="divide-y rounded-xl border">
            {regras.map((r) => (
              <LinhaRegra key={r.id} regra={r} onAplicar={setAplicando} />
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">Nenhuma regra ainda.</p>
        )}
      </CardContent>
      <ConfirmarAplicar regra={aplicando} onClose={() => setAplicando(null)} />
    </Card>
  );
}

function LinhaRegra({
  regra: r,
  onAplicar,
}: {
  regra: RegraCategoria;
  onAplicar: (r: RegraCategoria) => void;
}) {
  const [excluindo, startExcluir] = useTransition();
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-sm">
      <span className="font-medium break-all">“{r.termo}”</span>
      <ArrowRight className="size-3.5 text-muted-foreground" aria-hidden />
      <Badge variant={r.tipo === "receita" ? "secondary" : "outline"}>
        {r.categoriaNome}
      </Badge>
      <span className="ml-auto flex items-center gap-1">
        {r.aTrocar > 0 && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onAplicar(r)}
            title="Mover para esta categoria os lançamentos que a regra pega"
          >
            <Wand2 />
            Aplicar a {r.aTrocar}{" "}
            {r.aTrocar === 1 ? "lançamento" : "lançamentos"}
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`Excluir a regra “${r.termo}”`}
          disabled={excluindo}
          onClick={() =>
            startExcluir(async () => {
              const res = await excluirRegra(r.id);
              if (!res.ok) toast.error(res.erro);
              else toast.success("Regra excluída");
            })
          }
        >
          {excluindo ? <Loader2 className="animate-spin" /> : <Trash2 />}
        </Button>
      </span>
    </li>
  );
}

/** Confirma antes de mudar a categoria de lançamentos que já existem. */
function ConfirmarAplicar({
  regra,
  onClose,
}: {
  regra: RegraCategoria | null;
  onClose: () => void;
}) {
  const [pendente, startTransition] = useTransition();
  return (
    <Dialog open={!!regra} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        {regra && (
          <>
            <DialogHeader>
              <DialogTitle>Aplicar a regra “{regra.termo}”?</DialogTitle>
              <DialogDescription>
                {regra.aTrocar}{" "}
                {regra.aTrocar === 1
                  ? "lançamento cuja descrição contém o termo vai"
                  : "lançamentos cuja descrição contém o termo vão"}{" "}
                para a categoria <strong>{regra.categoriaNome}</strong>. Dá para
                desfazer só trocando a categoria de cada um de volta.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={onClose} disabled={pendente}>
                Cancelar
              </Button>
              <Button
                disabled={pendente}
                onClick={() =>
                  startTransition(async () => {
                    const r = await aplicarRegra(regra.id);
                    if (!r.ok) return void toast.error(r.erro);
                    toast.success(
                      `${r.dados.alterados} ${r.dados.alterados === 1 ? "lançamento movido" : "lançamentos movidos"} para ${regra.categoriaNome}`,
                    );
                    onClose();
                  })
                }
              >
                {pendente && <Loader2 className="animate-spin" />}
                Aplicar
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
