import { oauthProviderAuthServerMetadata } from "@better-auth/oauth-provider";
import { auth } from "@/lib/auth";

// Metadados do servidor OAuth (RFC 8414) para o emissor /api/auth.
export const GET = oauthProviderAuthServerMetadata(auth);
