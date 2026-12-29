import { auth } from "@/lib/auth";

// Metadados do recurso protegido (RFC 9728): o plugin mcp responde a este caminho.
export const GET = (req: Request) => auth.handler(req);
