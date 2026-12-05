"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CategoriaSheet, type CategoriaEmEdicao } from "./categoria-sheet";

export function NovaCategoriaButton() {
  const [categoria, setCategoria] = useState<CategoriaEmEdicao>();
  return (
    <>
      <Button size="sm" onClick={() => setCategoria({})}>
        <Plus /> Nova categoria
      </Button>
      <CategoriaSheet categoria={categoria} onClose={() => setCategoria(undefined)} />
    </>
  );
}
