import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { categoria } from "@/lib/db/schema";
import { ErroDeUsuario } from "@/lib/resultado";

/** Garante que a categoria existe e pertence ao usuário. */
export async function categoriaDoUsuario(userId: string, categoriaId: number) {
  const [cat] = await db
    .select({ id: categoria.id, tipo: categoria.tipo })
    .from(categoria)
    .where(and(eq(categoria.id, categoriaId), eq(categoria.userId, userId)));
  if (!cat) throw new ErroDeUsuario("Categoria não encontrada");
  return { ...cat, userId: userId };
}
