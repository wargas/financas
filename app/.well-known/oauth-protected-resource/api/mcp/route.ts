import { auth } from "@/lib/auth";

// Metadados do recurso /api/mcp (RFC 9728), servidos pelo plugin mcp.
export const GET = (req: Request) => auth.handler(req);
