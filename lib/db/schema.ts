import {
  bigint,
  boolean,
  date,
  index,
  int,
  json,
  mysqlEnum,
  mysqlTable,
  smallint,
  tinyint,
  uniqueIndex,
  text,
  timestamp,
  varchar,
} from "drizzle-orm/mysql-core";

// Tabelas exigidas pelo better-auth (email + senha).
export const user = mysqlTable("user", {
  id: varchar("id", { length: 36 }).primaryKey(),
  name: text("name").notNull(),
  email: varchar("email", { length: 255 }).notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: timestamp("created_at", { fsp: 3 }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { fsp: 3 })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export const session = mysqlTable("session", {
  id: varchar("id", { length: 36 }).primaryKey(),
  expiresAt: timestamp("expires_at", { fsp: 3 }).notNull(),
  token: varchar("token", { length: 255 }).notNull().unique(),
  createdAt: timestamp("created_at", { fsp: 3 }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { fsp: 3 })
    .notNull()
    .$onUpdate(() => new Date()),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: varchar("user_id", { length: 36 })
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
});

export const account = mysqlTable("account", {
  id: varchar("id", { length: 36 }).primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: varchar("user_id", { length: 36 })
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at", { fsp: 3 }),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { fsp: 3 }),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("created_at", { fsp: 3 }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { fsp: 3 })
    .notNull()
    .$onUpdate(() => new Date()),
});

export const verification = mysqlTable("verification", {
  id: varchar("id", { length: 36 }).primaryKey(),
  identifier: varchar("identifier", { length: 255 }).notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at", { fsp: 3 }).notNull(),
  createdAt: timestamp("created_at", { fsp: 3 }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { fsp: 3 })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

// ---------------------------------------------------------------------------
// OAuth para o servidor MCP (plugins jwt e mcp do better-auth). Listas e JSON
// ficam em texto: no MySQL o adaptador do better-auth grava como string.
// ---------------------------------------------------------------------------

const ts = (nome: string) => timestamp(nome, { fsp: 3 });
const refUser = (nome: string) =>
  varchar(nome, { length: 36 }).references(() => user.id, {
    onDelete: "cascade",
  });

// Chaves que assinam os tokens de acesso (plugin jwt).
export const jwks = mysqlTable("jwks", {
  id: varchar("id", { length: 36 }).primaryKey(),
  publicKey: text("public_key").notNull(),
  privateKey: text("private_key").notNull(),
  createdAt: ts("created_at").notNull(),
  expiresAt: ts("expires_at"),
  alg: varchar("alg", { length: 32 }),
  crv: varchar("crv", { length: 32 }),
});

// Aplicativo cliente (ex.: o conector do Claude).
export const oauthClient = mysqlTable(
  "oauth_client",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    clientId: varchar("client_id", { length: 255 }).notNull().unique(),
    clientSecret: text("client_secret"),
    clientDiscoveryId: varchar("client_discovery_id", { length: 255 }),
    disabled: boolean("disabled").default(false),
    skipConsent: boolean("skip_consent"),
    enableEndSession: boolean("enable_end_session"),
    subjectType: varchar("subject_type", { length: 32 }),
    scopes: text("scopes"),
    clientCredentialsScopes: text("client_credentials_scopes"),
    userId: refUser("user_id"),
    createdAt: ts("created_at"),
    updatedAt: ts("updated_at"),
    name: text("name"),
    uri: text("uri"),
    icon: text("icon"),
    contacts: text("contacts"),
    tos: text("tos"),
    policy: text("policy"),
    softwareId: text("software_id"),
    softwareVersion: text("software_version"),
    softwareStatement: text("software_statement"),
    redirectUris: text("redirect_uris").notNull(),
    postLogoutRedirectUris: text("post_logout_redirect_uris"),
    backchannelLogoutUri: text("backchannel_logout_uri"),
    backchannelLogoutSessionRequired: boolean(
      "backchannel_logout_session_required",
    ),
    tokenEndpointAuthMethod: varchar("token_endpoint_auth_method", {
      length: 64,
    }),
    applicationType: varchar("application_type", { length: 32 }),
    jwks: text("jwks"),
    jwksUri: text("jwks_uri"),
    grantTypes: text("grant_types"),
    responseTypes: text("response_types"),
    requirePKCE: boolean("require_pkce"),
    dpopBoundAccessTokens: boolean("dpop_bound_access_tokens").default(false),
    referenceId: varchar("reference_id", { length: 255 }),
    metadata: text("metadata"),
  },
  (t) => [index("oauth_client_user_idx").on(t.userId)],
);

// Recurso protegido (o próprio servidor MCP).
export const oauthResource = mysqlTable("oauth_resource", {
  id: varchar("id", { length: 36 }).primaryKey(),
  identifier: varchar("identifier", { length: 255 }).notNull().unique(),
  name: text("name").notNull(),
  accessTokenTtl: int("access_token_ttl"),
  refreshTokenTtl: int("refresh_token_ttl"),
  signingAlgorithm: varchar("signing_algorithm", { length: 32 }),
  signingKeyId: varchar("signing_key_id", { length: 255 }),
  allowedScopes: text("allowed_scopes"),
  customClaims: text("custom_claims"),
  dpopBoundAccessTokensRequired: boolean(
    "dpop_bound_access_tokens_required",
  ).default(false),
  disabled: boolean("disabled").default(false),
  createdAt: ts("created_at"),
  updatedAt: ts("updated_at"),
  policyVersion: int("policy_version").default(1),
  metadata: text("metadata"),
});

const refClient = (nome: string) =>
  varchar(nome, { length: 255 })
    .notNull()
    .references(() => oauthClient.clientId, { onDelete: "cascade" });
const refSession = (nome: string) =>
  varchar(nome, { length: 36 }).references(() => session.id, {
    onDelete: "set null",
  });

// Quais clientes podem pedir quais recursos.
export const oauthClientResource = mysqlTable(
  "oauth_client_resource",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    clientId: refClient("client_id"),
    resourceId: varchar("resource_id", { length: 255 })
      .notNull()
      .references(() => oauthResource.identifier, { onDelete: "cascade" }),
    metadata: text("metadata"),
    createdAt: ts("created_at"),
  },
  (t) => [
    uniqueIndex("oauth_client_resource_uq").on(t.clientId, t.resourceId),
    index("oauth_client_resource_resource_idx").on(t.resourceId),
  ],
);

export const oauthRefreshToken = mysqlTable(
  "oauth_refresh_token",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    token: varchar("token", { length: 255 }).notNull().unique(),
    clientId: refClient("client_id"),
    sessionId: refSession("session_id"),
    userId: refUser("user_id").notNull(),
    referenceId: varchar("reference_id", { length: 255 }),
    authorizationCodeId: varchar("authorization_code_id", { length: 255 }),
    resources: text("resources"),
    requestedUserInfoClaims: text("requested_user_info_claims"),
    expiresAt: ts("expires_at"),
    createdAt: ts("created_at"),
    revoked: ts("revoked"),
    rotatedAt: ts("rotated_at"),
    rotationReplayResponse: text("rotation_replay_response"),
    rotationReplayExpiresAt: ts("rotation_replay_expires_at"),
    authTime: ts("auth_time"),
    confirmation: text("confirmation"),
    scopes: text("scopes").notNull(),
  },
  (t) => [
    index("oauth_refresh_token_client_idx").on(t.clientId),
    index("oauth_refresh_token_session_idx").on(t.sessionId),
    index("oauth_refresh_token_user_idx").on(t.userId),
    index("oauth_refresh_token_code_idx").on(t.authorizationCodeId),
  ],
);

export const oauthAccessToken = mysqlTable(
  "oauth_access_token",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    token: varchar("token", { length: 255 }).unique(),
    clientId: refClient("client_id"),
    sessionId: refSession("session_id"),
    userId: refUser("user_id"),
    referenceId: varchar("reference_id", { length: 255 }),
    authorizationCodeId: varchar("authorization_code_id", { length: 255 }),
    resources: text("resources"),
    requestedUserInfoClaims: text("requested_user_info_claims"),
    refreshId: varchar("refresh_id", { length: 36 }).references(
      () => oauthRefreshToken.id,
      { onDelete: "cascade" },
    ),
    expiresAt: ts("expires_at"),
    createdAt: ts("created_at"),
    revoked: ts("revoked"),
    confirmation: text("confirmation"),
    scopes: text("scopes").notNull(),
  },
  (t) => [
    index("oauth_access_token_client_idx").on(t.clientId),
    index("oauth_access_token_session_idx").on(t.sessionId),
    index("oauth_access_token_user_idx").on(t.userId),
    index("oauth_access_token_code_idx").on(t.authorizationCodeId),
    index("oauth_access_token_refresh_idx").on(t.refreshId),
  ],
);

// O que o usuário já autorizou para cada cliente.
export const oauthConsent = mysqlTable(
  "oauth_consent",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    clientId: refClient("client_id"),
    userId: refUser("user_id"),
    referenceId: varchar("reference_id", { length: 255 }),
    resources: text("resources"),
    requestedUserInfoClaims: text("requested_user_info_claims"),
    scopes: text("scopes").notNull(),
    createdAt: ts("created_at"),
    updatedAt: ts("updated_at"),
  },
  (t) => [
    index("oauth_consent_client_idx").on(t.clientId),
    index("oauth_consent_user_idx").on(t.userId),
  ],
);

// `jti` já usados em asserções de cliente (o id é um digest).
export const oauthClientAssertion = mysqlTable("oauth_client_assertion", {
  id: varchar("id", { length: 255 }).primaryKey(),
  expiresAt: ts("expires_at").notNull(),
});

// ---------------------------------------------------------------------------
// Planejamento anual
// ---------------------------------------------------------------------------

export const categoria = mysqlTable(
  "categoria",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: varchar("user_id", { length: 36 })
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    nome: varchar("nome", { length: 100 }).notNull(),
    tipo: mysqlEnum("tipo", ["receita", "despesa"]).notNull(),
    ordem: int("ordem").notNull().default(0),
    createdAt: timestamp("created_at", { fsp: 3 }).notNull().defaultNow(),
  },
  (t) => [index("categoria_user_idx").on(t.userId, t.tipo)],
);

// Valor planejado de uma categoria em um mês. Valores em centavos.
export const metaMensal = mysqlTable(
  "meta_mensal",
  {
    id: int("id").autoincrement().primaryKey(),
    categoriaId: int("categoria_id")
      .notNull()
      .references(() => categoria.id, { onDelete: "cascade" }),
    ano: smallint("ano").notNull(),
    mes: tinyint("mes").notNull(), // 1..12
    valorCentavos: bigint("valor_centavos", { mode: "number" })
      .notNull()
      .default(0),
  },
  (t) => [
    uniqueIndex("meta_categoria_ano_mes_uq").on(t.categoriaId, t.ano, t.mes),
  ],
);

export type Categoria = typeof categoria.$inferSelect;
export type TipoCategoria = Categoria["tipo"];

// ---------------------------------------------------------------------------
// Lançamentos (receitas e despesas efetivas)
// ---------------------------------------------------------------------------

export const FORMAS_PAGAMENTO = ["a_vista", "cartao"] as const;
export type FormaPagamento = (typeof FORMAS_PAGAMENTO)[number];

export const lancamento = mysqlTable(
  "lancamento",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: varchar("user_id", { length: 36 })
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    categoriaId: int("categoria_id")
      .notNull()
      .references(() => categoria.id, { onDelete: "restrict" }),
    descricao: varchar("descricao", { length: 200 }).notNull(),
    valorCentavos: bigint("valor_centavos", { mode: "number" }).notNull(),
    data: date("data", { mode: "string" }).notNull(), // YYYY-MM-DD
    // Mês a que o lançamento pertence no planejamento (sempre dia 01). Por padrão,
    // o mês da data; pode diferir (ex.: salário pago no fim do mês anterior).
    competencia: date("competencia", { mode: "string" }).notNull(), // YYYY-MM-01
    // Recorrente = uma parcela por mês, todas com o mesmo serie_id.
    recorrente: boolean("recorrente").notNull().default(false),
    serieId: varchar("serie_id", { length: 36 }),
    parcela: smallint("parcela"),
    totalParcelas: smallint("total_parcelas"),
    pago: boolean("pago").notNull().default(false),
    // Sem efeito: o lançamento fica registrado com o valor, mas não entra em nenhum total.
    semEfeito: boolean("sem_efeito").notNull().default(false),
    // Como foi pago: à vista (conta, dinheiro, Pix…) ou no cartão de crédito.
    formaPagamento: mysqlEnum("forma_pagamento", FORMAS_PAGAMENTO)
      .notNull()
      .default("a_vista"),
    // Conta ou cartão do Despezzas (id dele) por onde passou: cartão quando a forma
    // de pagamento é cartão, conta quando é à vista. Nulo = não informado.
    origemId: varchar("origem_id", { length: 64 }),
    observacao: text("observacao"),
    // Origem externa (ex.: "despezzas:<id>:<data>"), evita importar o mesmo item duas vezes.
    externoId: varchar("externo_id", { length: 120 }),
    // Cadastrado à mão e depois vinculado (externo_id) a um item do Despezzas;
    // a conciliação pode ser desfeita, a importação não.
    conciliado: boolean("conciliado").notNull().default(false),
    // Gerado a partir de uma assinatura (um por mês de competência); excluir a
    // assinatura mantém os lançamentos.
    assinaturaId: int("assinatura_id").references(() => assinatura.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { fsp: 3 }).notNull().defaultNow(),
  },
  (t) => [
    index("lancamento_user_data_idx").on(t.userId, t.data),
    index("lancamento_assinatura_idx").on(t.assinaturaId, t.competencia),
    index("lancamento_user_competencia_idx").on(t.userId, t.competencia),
    index("lancamento_serie_idx").on(t.serieId),
    uniqueIndex("lancamento_user_externo_uq").on(t.userId, t.externoId),
  ],
);

export type Lancamento = typeof lancamento.$inferSelect;

// Chaves de origem externa de lançamentos que foram unificados a este (a principal
// continua em lancamento.externo_id). Mantém a importação reconhecendo os duplicados.
export const lancamentoExterno = mysqlTable(
  "lancamento_externo",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: varchar("user_id", { length: 36 })
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    lancamentoId: int("lancamento_id")
      .notNull()
      .references(() => lancamento.id, { onDelete: "cascade" }),
    externoId: varchar("externo_id", { length: 120 }).notNull(),
  },
  (t) => [
    uniqueIndex("lancamento_externo_uq").on(t.userId, t.externoId),
    index("lancamento_externo_lancamento_idx").on(t.lancamentoId),
  ],
);

// Faturas do cartão (o origem_id do lançamento) em que uma compra entra: uma linha
// por parcela, com o mês do vencimento (sempre dia 01) e a parte do valor. O
// lançamento continua com o valor inteiro; as partes somam esse valor. Parcelas
// antecipadas ficam numa fatura anterior, junto com outras da mesma compra.
export const lancamentoFatura = mysqlTable(
  "lancamento_fatura",
  {
    id: int("id").autoincrement().primaryKey(),
    lancamentoId: int("lancamento_id")
      .notNull()
      .references(() => lancamento.id, { onDelete: "cascade" }),
    faturaMes: date("fatura_mes", { mode: "string" }).notNull(),
    valorCentavos: bigint("valor_centavos", { mode: "number" }).notNull(),
    parcela: smallint("parcela").notNull(),
    totalParcelas: smallint("total_parcelas").notNull(),
  },
  (t) => [
    // Uma fatura pode ter mais de uma parcela da compra (parcelas antecipadas).
    uniqueIndex("lancamento_fatura_parcela_uq").on(t.lancamentoId, t.parcela),
    index("lancamento_fatura_mes_idx").on(t.faturaMes),
  ],
);

// Tags livres do usuário (ex.: "viagem-2026", "reembolsável"); um lançamento pode ter várias.
export const tag = mysqlTable(
  "tag",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: varchar("user_id", { length: 36 })
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    nome: varchar("nome", { length: 40 }).notNull(),
  },
  (t) => [uniqueIndex("tag_user_nome_uq").on(t.userId, t.nome)],
);

export const lancamentoTag = mysqlTable(
  "lancamento_tag",
  {
    id: int("id").autoincrement().primaryKey(),
    lancamentoId: int("lancamento_id")
      .notNull()
      .references(() => lancamento.id, { onDelete: "cascade" }),
    tagId: int("tag_id")
      .notNull()
      .references(() => tag.id, { onDelete: "cascade" }),
  },
  (t) => [
    uniqueIndex("lancamento_tag_uq").on(t.lancamentoId, t.tagId),
    index("lancamento_tag_tag_idx").on(t.tagId),
  ],
);

// Pares de lançamentos que o usuário disse não serem duplicados (menor id em "a").
export const duplicadoIgnorado = mysqlTable(
  "duplicado_ignorado",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: varchar("user_id", { length: 36 })
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    lancamentoA: int("lancamento_a")
      .notNull()
      .references(() => lancamento.id, { onDelete: "cascade" }),
    lancamentoB: int("lancamento_b")
      .notNull()
      .references(() => lancamento.id, { onDelete: "cascade" }),
  },
  (t) => [
    uniqueIndex("duplicado_ignorado_uq").on(
      t.userId,
      t.lancamentoA,
      t.lancamentoB,
    ),
    index("duplicado_ignorado_b_idx").on(t.lancamentoB),
  ],
);

// Transações do Despezzas marcadas "sem efeito" na importação: ficam escondidas
// nas próximas consultas (a chave é a mesma do externo_id do lançamento).
export const despezzasSemEfeito = mysqlTable(
  "despezzas_sem_efeito",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: varchar("user_id", { length: 36 })
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    chave: varchar("chave", { length: 120 }).notNull(),
    createdAt: timestamp("created_at", { fsp: 3 }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("despezzas_sem_efeito_uq").on(t.userId, t.chave)],
);

// Respostas guardadas da API do Despezzas (ex.: faturas), atualizadas só quando o
// usuário pede. As credenciais do Despezzas são globais, então o cache também é.
export const despezzasCache = mysqlTable(
  "despezzas_cache",
  {
    id: int("id").autoincrement().primaryKey(),
    // Cada usuário consulta o Despezzas com as próprias credenciais.
    userId: varchar("user_id", { length: 36 })
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    chave: varchar("chave", { length: 120 }).notNull(),
    dados: json("dados").notNull(),
    atualizadoEm: timestamp("atualizado_em", { fsp: 3 }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("despezzas_cache_user_chave_uq").on(t.userId, t.chave)],
);

// Credenciais da API do Despezzas de cada usuário (token e secret), cifradas
// com CREDENCIAIS_CHAVE (ver lib/cripto.ts).
export const despezzasCredencial = mysqlTable("despezzas_credencial", {
  userId: varchar("user_id", { length: 36 })
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  tokenCifrado: varchar("token_cifrado", { length: 512 }).notNull(),
  secretCifrado: varchar("secret_cifrado", { length: 512 }).notNull(),
  /** Final do token, para identificar sem mostrar o segredo (ex.: "…a1b2"). */
  tokenFinal: varchar("token_final", { length: 8 }).notNull(),
  /** Nome e e-mail da conta no Despezzas, conferidos ao salvar. */
  conta: varchar("conta", { length: 200 }),
  atualizadoEm: timestamp("atualizado_em", { fsp: 3 }).notNull().defaultNow(),
});

// Notificações por WhatsApp (API wuzapi em wa.deltex.com.br) de cada usuário: a
// chave da API (cifrada com CREDENCIAIS_CHAVE) e o destino das mensagens.
export const notificacaoWhatsapp = mysqlTable("notificacao_whatsapp", {
  userId: varchar("user_id", { length: 36 })
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  tokenCifrado: varchar("token_cifrado", { length: 512 }).notNull(),
  /** Final da chave, para identificar sem mostrar o segredo. */
  tokenFinal: varchar("token_final", { length: 8 }).notNull(),
  /** Número (só dígitos, com DDI) ou JID do WhatsApp (ex.: "…@lid", "…@g.us"). */
  telefone: varchar("telefone", { length: 120 }).notNull(),
  /** Avisar quando o espelho trouxer transações novas do Despezzas. */
  novasTransacoes: boolean("novas_transacoes").notNull().default(true),
  atualizadoEm: timestamp("atualizado_em", { fsp: 3 }).notNull().defaultNow(),
});

// Espelho do Despezzas: cópia das transações, contas e cartões de cada usuário,
// mantida pelo serviço de sincronização (espelho/worker.ts). O app lê daqui em vez
// de consultar a API a cada tela. `dados` guarda o item como a API devolveu.
export const despezzasEspelhoTransacao = mysqlTable(
  "despezzas_espelho_transacao",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: varchar("user_id", { length: 36 })
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    despezzasId: varchar("despezzas_id", { length: 64 }).notNull(),
    data: date("data", { mode: "string" }).notNull(),
    tipo: varchar("tipo", { length: 16 }).notNull(),
    titulo: varchar("titulo", { length: 512 }).notNull(),
    descricao: text("descricao"),
    contaId: varchar("conta_id", { length: 64 }),
    cartaoId: varchar("cartao_id", { length: 64 }),
    dados: json("dados").notNull(),
  },
  (t) => [
    uniqueIndex("despezzas_espelho_transacao_uq").on(
      t.userId,
      t.despezzasId,
      t.data,
    ),
    index("despezzas_espelho_transacao_data_idx").on(t.userId, t.data),
  ],
);

export const despezzasEspelhoConta = mysqlTable(
  "despezzas_espelho_conta",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: varchar("user_id", { length: 36 })
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    despezzasId: varchar("despezzas_id", { length: 64 }).notNull(),
    dados: json("dados").notNull(),
  },
  (t) => [
    uniqueIndex("despezzas_espelho_conta_uq").on(t.userId, t.despezzasId),
  ],
);

export const despezzasEspelhoCartao = mysqlTable(
  "despezzas_espelho_cartao",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: varchar("user_id", { length: 36 })
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    despezzasId: varchar("despezzas_id", { length: 64 }).notNull(),
    dados: json("dados").notNull(),
  },
  (t) => [
    uniqueIndex("despezzas_espelho_cartao_uq").on(t.userId, t.despezzasId),
  ],
);

/** Situação do espelho de cada usuário: período coberto e última sincronização. */
export const despezzasEspelhoStatus = mysqlTable("despezzas_espelho_status", {
  userId: varchar("user_id", { length: 36 })
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  /** Período das transações espelhadas (YYYY-MM-DD, inclusivo). */
  de: date("de", { mode: "string" }),
  ate: date("ate", { mode: "string" }),
  /** Última sincronização completa; null enquanto nenhuma deu certo. */
  sincronizadoEm: timestamp("sincronizado_em", { fsp: 3 }),
  transacoes: int("transacoes").notNull().default(0),
  /** Última tentativa (com ou sem sucesso) e o erro dela, se houve. */
  tentadoEm: timestamp("tentado_em", { fsp: 3 }).notNull().defaultNow(),
  erro: varchar("erro", { length: 500 }),
});

// Vínculo lembrado entre a categoria do Despezzas e a categoria do app.
export const mapeamentoDespezzas = mysqlTable(
  "mapeamento_despezzas",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: varchar("user_id", { length: 36 })
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    despezzasCategoriaId: varchar("despezzas_categoria_id", {
      length: 64,
    }).notNull(),
    categoriaId: int("categoria_id")
      .notNull()
      .references(() => categoria.id, { onDelete: "cascade" }),
  },
  (t) => [
    uniqueIndex("mapeamento_user_cat_uq").on(t.userId, t.despezzasCategoriaId),
  ],
);

// ---------------------------------------------------------------------------
// Fluxo de caixa simples (uma conta só, independente dos lançamentos)
// ---------------------------------------------------------------------------

// Entrada ou saída do caixa.
export const caixaMovimento = mysqlTable(
  "caixa_movimento",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: varchar("user_id", { length: 36 })
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    data: date("data", { mode: "string" }).notNull(), // YYYY-MM-DD
    descricao: varchar("descricao", { length: 200 }).notNull(),
    tipo: mysqlEnum("tipo", ["entrada", "saida"]).notNull(),
    valorCentavos: bigint("valor_centavos", { mode: "number" }).notNull(), // sempre positivo
    // Mês de referência (YYYY-MM-01); por padrão, o mês da data.
    competencia: date("competencia", { mode: "string" }).notNull(),
    // Já pago/recebido (saiu ou entrou de fato no caixa).
    pago: boolean("pago").notNull().default(false),
    // Origem do movimento (ex.: "fatura:<cartão>:<YYYY-MM>"), para atualizá-lo em vez de duplicar.
    origem: varchar("origem", { length: 120 }),
    createdAt: timestamp("created_at", { fsp: 3 }).notNull().defaultNow(),
  },
  (t) => [
    index("caixa_movimento_user_data_idx").on(t.userId, t.data),
    index("caixa_movimento_user_competencia_idx").on(t.userId, t.competencia),
    uniqueIndex("caixa_movimento_user_origem_uq").on(t.userId, t.origem),
  ],
);

// Produto do estoque de casa (ex.: arroz, café).
export const estoqueProduto = mysqlTable(
  "estoque_produto",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: varchar("user_id", { length: 36 })
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    nome: varchar("nome", { length: 100 }).notNull(),
    unidade: varchar("unidade", { length: 10 }).notNull().default("un"),
    createdAt: timestamp("created_at", { fsp: 3 }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("estoque_produto_user_nome_uq").on(t.userId, t.nome)],
);

// Compra (soma ao saldo) ou apuração (saldo contado no dia; a diferença é o consumo).
export const estoqueMovimento = mysqlTable(
  "estoque_movimento",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: varchar("user_id", { length: 36 })
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    produtoId: int("produto_id")
      .notNull()
      .references(() => estoqueProduto.id, { onDelete: "cascade" }),
    data: date("data", { mode: "string" }).notNull(), // YYYY-MM-DD
    tipo: mysqlEnum("tipo", ["compra", "apuracao"]).notNull(),
    // Quantidade em milésimos da unidade (1,5 kg = 1500).
    quantidadeMilesimos: bigint("quantidade_milesimos", {
      mode: "number",
    }).notNull(),
    createdAt: timestamp("created_at", { fsp: 3 }).notNull().defaultNow(),
  },
  (t) => [
    index("estoque_movimento_user_data_idx").on(t.userId, t.data),
    index("estoque_movimento_produto_data_idx").on(t.produtoId, t.data),
  ],
);

// Compra planejada (lista de compras); ao virar compra, guarda a data em que foi comprada.
export const estoquePlano = mysqlTable(
  "estoque_plano",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: varchar("user_id", { length: 36 })
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    nome: varchar("nome", { length: 100 }).notNull(),
    compradoEm: date("comprado_em", { mode: "string" }), // YYYY-MM-DD; null = ainda planejado
    createdAt: timestamp("created_at", { fsp: 3 }).notNull().defaultNow(),
  },
  (t) => [index("estoque_plano_user_idx").on(t.userId, t.compradoEm)],
);

export const estoquePlanoItem = mysqlTable(
  "estoque_plano_item",
  {
    id: int("id").autoincrement().primaryKey(),
    planoId: int("plano_id")
      .notNull()
      .references(() => estoquePlano.id, { onDelete: "cascade" }),
    produtoId: int("produto_id")
      .notNull()
      .references(() => estoqueProduto.id, { onDelete: "cascade" }),
    quantidadeMilesimos: bigint("quantidade_milesimos", {
      mode: "number",
    }).notNull(),
    // Marcado na hora da compra, no mercado ("já peguei").
    pego: boolean("pego").notNull().default(false),
  },
  (t) => [
    uniqueIndex("estoque_plano_item_uq").on(t.planoId, t.produtoId),
    index("estoque_plano_item_produto_idx").on(t.produtoId),
  ],
);

// Empréstimo cadastrado à mão. Valores em centavos; taxa mensal em partes por milhão
// (1,99% a.m. = 0,0199 = 19900). `primeiraParcela` (YYYY-MM-01) é opcional e serve
// para estimar as parcelas pagas e o saldo devedor.
export const emprestimo = mysqlTable(
  "emprestimo",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: varchar("user_id", { length: 36 })
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    descricao: varchar("descricao", { length: 150 }).notNull(),
    valorCentavos: bigint("valor_centavos", { mode: "number" }).notNull(),
    taxaMensalPpm: int("taxa_mensal_ppm").notNull(),
    parcelaCentavos: bigint("parcela_centavos", { mode: "number" }).notNull(),
    prazoMeses: smallint("prazo_meses").notNull(),
    primeiraParcela: date("primeira_parcela", { mode: "string" }),
    // Juros do 1º período: dias entre a contratação e a 1ª parcela.
    dataContratacao: date("data_contratacao", { mode: "string" }),
    // Valor inicial da parcela balão (cobrada com a última, corrigida pela taxa).
    balaoCentavos: bigint("balao_centavos", { mode: "number" })
      .notNull()
      .default(0),
    createdAt: timestamp("created_at", { fsp: 3 }).notNull().defaultNow(),
  },
  (t) => [index("emprestimo_user_idx").on(t.userId)],
);

// Parcela marcada à mão como paga (ou não paga). Sem registro, vale a data:
// vencida = paga.
export const emprestimoParcela = mysqlTable(
  "emprestimo_parcela",
  {
    id: int("id").autoincrement().primaryKey(),
    emprestimoId: int("emprestimo_id")
      .notNull()
      .references(() => emprestimo.id, { onDelete: "cascade" }),
    numero: smallint("numero").notNull(),
    paga: boolean("paga").notNull(),
  },
  (t) => [uniqueIndex("emprestimo_parcela_uq").on(t.emprestimoId, t.numero)],
);

// ---------------------------------------------------------------------------
// Assinaturas (serviços cobrados todo mês)
// ---------------------------------------------------------------------------

export const assinatura = mysqlTable(
  "assinatura",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: varchar("user_id", { length: 36 })
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    descricao: varchar("descricao", { length: 150 }).notNull(),
    valorCentavos: bigint("valor_centavos", { mode: "number" }).notNull(),
    // Dia do mês em que vence (1..31); em meses mais curtos, o último dia.
    diaVencimento: tinyint("dia_vencimento").notNull(),
    // Cartão de crédito do Despezzas em que é cobrada (opcional). O nome fica
    // guardado para aparecer mesmo sem consultar o Despezzas.
    cartaoId: varchar("cartao_id", { length: 64 }),
    cartaoNome: varchar("cartao_nome", { length: 120 }),
    createdAt: timestamp("created_at", { fsp: 3 }).notNull().defaultNow(),
  },
  (t) => [index("assinatura_user_idx").on(t.userId)],
);

// ---------------------------------------------------------------------------
// Compras parceladas no cartão de crédito
// ---------------------------------------------------------------------------

export const compraParcelada = mysqlTable(
  "compra_parcelada",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: varchar("user_id", { length: 36 })
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    descricao: varchar("descricao", { length: 150 }).notNull(),
    valorParcelaCentavos: bigint("valor_parcela_centavos", {
      mode: "number",
    }).notNull(),
    quantidade: smallint("quantidade").notNull(),
    // Mês (fatura) da 1ª parcela, sempre dia 01.
    primeiraParcela: date("primeira_parcela", { mode: "string" }).notNull(),
    // Cartão de crédito do Despezzas; o nome fica guardado para aparecer mesmo
    // sem consultar o Despezzas.
    cartaoId: varchar("cartao_id", { length: 64 }).notNull(),
    cartaoNome: varchar("cartao_nome", { length: 120 }).notNull(),
    createdAt: timestamp("created_at", { fsp: 3 }).notNull().defaultNow(),
  },
  (t) => [index("compra_parcelada_user_idx").on(t.userId)],
);

// Parcela de uma compra parcelada lançada em outro mês (ex.: a última parcela
// adiantada para a fatura anterior). Guarda o deslocamento em meses em relação
// ao mês original da parcela, para acompanhar mudanças no mês da 1ª parcela.
export const compraParcelaAjuste = mysqlTable(
  "compra_parcela_ajuste",
  {
    id: int("id").autoincrement().primaryKey(),
    compraId: int("compra_id")
      .notNull()
      .references(() => compraParcelada.id, { onDelete: "cascade" }),
    parcela: smallint("parcela").notNull(),
    deslocamento: smallint("deslocamento").notNull(),
  },
  (t) => [
    uniqueIndex("compra_parcela_ajuste_uq").on(t.compraId, t.parcela),
  ],
);

// Parcela de uma compra parcelada marcada como paga antes do mês dela passar
// (ex.: a fatura do mês já foi paga, ou parcelas antecipadas). Parcelas de
// meses anteriores contam como pagas sem precisar marcar.
export const compraParcelaPaga = mysqlTable(
  "compra_parcela_paga",
  {
    id: int("id").autoincrement().primaryKey(),
    compraId: int("compra_id")
      .notNull()
      .references(() => compraParcelada.id, { onDelete: "cascade" }),
    parcela: smallint("parcela").notNull(),
    createdAt: timestamp("created_at", { fsp: 3 }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("compra_parcela_paga_uq").on(t.compraId, t.parcela)],
);
