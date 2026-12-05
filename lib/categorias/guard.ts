import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { categoria } from "@/lib/db/schema";
import { ErroDeUsuario } from "@/lib/resultado";
import { requireUser } from "@/lib/session";

/** Garante que a categoria existe e pertence ao usuário logado. */
export async function categoriaDoUsuario(categoriaId: number) {
  const user = await requireUser();
  const [cat] = await db
    .select({ id: categoria.id, tipo: categoria.tipo })
    .from(categoria)
    .where(and(eq(categoria.id, categoriaId), eq(categoria.userId, user.id)));
  if (!cat) throw new ErroDeUsuario("Categoria não encontrada");
  return { ...cat, userId: user.id };
}
