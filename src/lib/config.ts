export type ProviderName = "gemini" | "openai" | "ollama";

function required(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (!value) {
    throw new Error(`Missing required environment variable ${name}`);
  }
  return value;
}

function optional(name: string, fallback = ""): string {
  return process.env[name] ?? fallback;
}

function intEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function floatEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number.parseFloat(raw);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function getConfig() {
  const llmProvider = (optional("LLM_PROVIDER", "gemini") || "gemini") as ProviderName;
  const embeddingProvider = (optional("EMBEDDING_PROVIDER", llmProvider) ||
    llmProvider) as ProviderName;

  return {
    databaseUrl: optional("DATABASE_URL"),
    sessionSecret: optional("SESSION_SECRET", "dev-session-secret"),
    rateLimitSecret: optional("RATE_LIMIT_SECRET", "dev-rate-limit-secret"),
    llmProvider,
    llmModel: optional(
      "LLM_MODEL",
      llmProvider === "ollama" ? "qwen2.5:3b" : "gemini-3.5-flash-lite",
    ),
    embeddingProvider,
    embeddingModel: optional(
      "EMBEDDING_MODEL",
      embeddingProvider === "ollama" ? "nomic-embed-text" : "gemini-embedding-001",
    ),
    embeddingDimensions: intEnv("EMBEDDING_DIMENSIONS", 768),
    geminiApiKey: optional("GEMINI_API_KEY"),
    openaiApiKey: optional("OPENAI_API_KEY"),
    openaiBaseUrl: optional("OPENAI_BASE_URL", "https://api.openai.com/v1"),
    ollamaBaseUrl: optional("OLLAMA_BASE_URL", "http://127.0.0.1:11434"),
    llmTimeoutMs: intEnv("LLM_TIMEOUT_MS", 120000),
    embeddingTimeoutMs: intEnv("EMBEDDING_TIMEOUT_MS", 30000),
    retrievalTopK: intEnv("RETRIEVAL_TOP_K", 5),
    retrievalMinScore: floatEnv("RETRIEVAL_MIN_SCORE", 0.22),
    rateLimitWindowMax: intEnv("RATE_LIMIT_WINDOW_MAX", 8),
    rateLimitWindowMs: intEnv("RATE_LIMIT_WINDOW_MS", 600000),
    rateLimitDayMax: intEnv("RATE_LIMIT_DAY_MAX", 40),
  };
}

export function requireDatabaseUrl(): string {
  return required("DATABASE_URL");
}

export const DISCLAIMER =
  "Tena is an independent educational prototype. It explains published guideline text and is not a medical device, diagnosis, or substitute for professional judgment. Do not enter names, phone numbers, medical records, or other personal health information.";
