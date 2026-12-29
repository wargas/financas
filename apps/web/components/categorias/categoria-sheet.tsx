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
import { excluirCategoria, salvarCategoria } from "@/lib/categorias/actions";
import type { OpcaoCategoria } from "@financas/core/categorias/tipos";
import type { TipoCategoria } from "@financas/core/db/schema";

const TIPOS = { receita: "Receita", despesa: "Despesa" };

export type CategoriaEmEdicao = Partial<OpcaoCategoria>;

export function CategoriaSheet({
  categoria,
  onClose,
}: {
  /** `undefined` = fechado; objeto sem id = nova categoria. */
  categoria: CategoriaEmEdicao | undefined;
  onClose: () => void;
}) {
  return (
    <Sheet open={categoria !== undefined} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right">
        {categoria && (
          <Formulario key={categoria.id ?? "nova"} categoria={categoria} onClose={onClose} />
        )}
      </SheetContent>
    </Sheet>
  );
}

function Formulario({ categoria, onClose }: { categoria: CategoriaEmEdicao; onClose: () => void }) {
  const [nome, setNome] = useState(categoria.nome ?? "");
  const [tipo, setTipo] = useState<TipoCategoria>(categoria.tipo ?? "despesa");
  const [pendente, startTransition] = useTransition();
  const editando = categoria.id !== undefined;

  function salvar(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const r = await salvarCategoria({ id: categoria.id, nome, tipo });
      if (!r.ok) return void toast.error(r.erro);
      toast.success(editando ? "Categoria atualizada" : "Categoria criada");
      onClose();
    });
  }

  function excluir() {
    if (!categoria.id || !confirm(`Excluir a categoria "${categoria.nome}" e suas metas?`)) return;
    startTransition(async () => {
      const r = await excluirCategoria(categoria.id!);
      if (!r.ok) return void toast.error(r.erro);
      toast.success("Categoria excluída");
      onClose();
    });
  }

  return (
    <form onSubmit={salvar} className="flex h-full flex-col">
      <SheetHeader>
        <SheetTitle>{editando ? "Editar categoria" : "Nova categoria"}</SheetTitle>
        <SheetDescription>Agrupa lançamentos e metas do planejamento.</SheetDescription>
      </SheetHeader>
      <div className="flex flex-col gap-4 px-4">
        <div className="grid gap-2">
          <Label htmlFor="cat-nome">Nome</Label>
          <Input id="cat-nome" value={nome} onChange={(e) => setNome(e.target.value)} required autoFocus />
        </div>
        <div className="grid gap-2">
          <Label>Tipo</Label>
          <Select items={TIPOS} value={tipo} onValueChange={(v) => v && setTipo(v as TipoCategoria)}>
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="receita">Receita</SelectItem>
              <SelectItem value="despesa">Despesa</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      <SheetFooter>
        <Button type="submit" disabled={pendente}>
          Salvar
        </Button>
        {editando && (
          <Button type="button" variant="destructive" disabled={pendente} onClick={excluir}>
            Excluir categoria
          </Button>
        )}
      </SheetFooter>
    </form>
  );
}
