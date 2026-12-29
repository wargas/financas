import { rota } from "@/lib/api/rota";

/** Usuário da sessão (valida o token). */
export const GET = rota(async ({ user }) => ({ id: user.id, nome: user.name, email: user.email }));
