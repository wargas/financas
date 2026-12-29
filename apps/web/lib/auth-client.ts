import { createAuthClient } from "better-auth/react";
import { oauthProviderClient } from "@better-auth/oauth-provider/client";

// oauthProviderClient: no login e no consentimento de um app OAuth (o conector do
// Claude), manda junto a consulta assinada da URL para o fluxo continuar.
export const authClient = createAuthClient({
  plugins: [oauthProviderClient()],
});
export const { signIn, signUp, signOut, useSession } = authClient;
