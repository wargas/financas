"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { excluirProduto, salvarProduto } from "@/lib/estoque/actions";
import { UNIDADES } from "@/lib/estoque/tipos";

export type ProdutoEmEdicao = { id?: number; nome?: string; unidade?: string };

export function ProdutoSheet({
  produto,
  onClose,
}: {
  /** `undefined` = fechado; objeto sem id = novo produto. */
  produto: ProdutoEmEdicao | undefined;
  onClose: () => void;
}) {
  return (
    <Sheet open={produto !== undefined} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right">
        {produto && (
          <Formulario
            key={produto.id ?? "novo"}
            produto={produto}
            onClose={onClose}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}

function Formulario({
  produto,
  onClose,
}: {
  produto: ProdutoEmEdicao;
  onClose: () => void;
}) {
  const [nome, setNome] = useState(produto.nome ?? "");
  const [unidade, setUnidade] = useState(produto.unidade ?? "un");
  const [pendente, startTransition] = useTransition();
  const editando = produto.id !== undefined;

  function salvar(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const r = await salvarProduto({ id: produto.id, nome, unidade });
      if (!r.ok) return void toast.error(r.erro);
      toast.success(editando ? "Produto atualizado" : "Produto cadastrado");
      onClose();
    });
  }

  function excluir() {
    if (
      !produto.id ||
      !confirm(
        `Excluir "${produto.nome}" e todo o histórico de compras e apurações?`,
      )
    )
      return;
    startTransition(async () => {
      const r = await excluirProduto(produto.id!);
      if (!r.ok) return void toast.error(r.erro);
      toast.success("Produto excluído");
      onClose();
    });
  }

  return (
    <form onSubmit={salvar} className="flex h-full flex-col">
      <SheetHeader>
        <SheetTitle>{editando ? "Editar produto" : "Novo produto"}</SheetTitle>
        <SheetDescription>
          Item do estoque de casa, como arroz ou café.
        </SheetDescription>
      </SheetHeader>
      <div className="flex flex-col gap-4 px-4">
        <div className="grid gap-2">
          <Label htmlFor="produto-nome">Nome</Label>
          <Input
            id="produto-nome"
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            required
            maxLength={100}
            autoFocus
          />
        </div>
        <div className="grid gap-2">
          <Label>Unidade</Label>
          <Select
            items={UNIDADES}
            value={unidade}
            onValueChange={(v) => v && setUnidade(v)}
          >
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(UNIDADES).map(([valor, rotulo]) => (
                <SelectItem key={valor} value={valor}>
                  {rotulo}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">
            Compras e apurações são informadas nessa unidade.
          </p>
        </div>
      </div>
      <SheetFooter>
        <Button type="submit" disabled={pendente}>
          Salvar
        </Button>
        {editando && (
          <Button
            type="button"
            variant="destructive"
            disabled={pendente}
            onClick={excluir}
          >
            Excluir produto
          </Button>
        )}
      </SheetFooter>
    </form>
  );
}
