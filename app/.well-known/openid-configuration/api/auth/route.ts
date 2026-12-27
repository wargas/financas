import { oauthProviderOpenIdConfigMetadata } from "@better-auth/oauth-provider";
import { auth } from "@/lib/auth";

// Descoberta OpenID Connect para o emissor /api/auth.
export const GET = oauthProviderOpenIdConfigMetadata(auth);
