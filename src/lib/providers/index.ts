import { getConfig, type ProviderName } from "../config";

export class ProviderError extends Error {
  status: number;

  constructor(message: string, status = 502) {
    super(message);
    this.status = status;
  }
}

async function withTimeout<T>(
  run: (signal: AbortSignal) => Promise<T>,
  timeoutMs: number,
  label: string,
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await run(controller.signal);
  } catch (error) {
    if (controller.signal.aborted) {
      throw new ProviderError(`${label} timed out`, 504);
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

function normalize(values: number[], dimensions: number): number[] {
  const sliced = values.slice(0, dimensions);
  const norm = Math.sqrt(sliced.reduce((sum, value) => sum + value * value, 0));
  if (!norm) return sliced;
  return sliced.map((value) => value / norm);
}

async function geminiEmbed(texts: string[], signal: AbortSignal): Promise<number[][]> {
  const config = getConfig();
  if (!config.geminiApiKey) {
    throw new ProviderError("GEMINI_API_KEY is not configured", 503);
  }
  const { GoogleGenAI } = await import("@google/genai");
  const client = new GoogleGenAI({ apiKey: config.geminiApiKey });
  const response = await client.models.embedContent({
    model: config.embeddingModel,
    contents: texts,
    config: { outputDimensionality: config.embeddingDimensions, abortSignal: signal },
  });
  const embeddings = response.embeddings ?? [];
  return embeddings.map((item) => normalize(item.values ?? [], config.embeddingDimensions));
}

async function openaiEmbed(texts: string[], signal: AbortSignal): Promise<number[][]> {
  const config = getConfig();
  if (!config.openaiApiKey) {
    throw new ProviderError("OPENAI_API_KEY is not configured", 503);
  }
  const response = await fetch(`${config.openaiBaseUrl.replace(/\/$/, "")}/embeddings`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.openaiApiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: config.embeddingModel,
      input: texts,
      dimensions: config.embeddingDimensions,
    }),
    signal,
  });
  if (response.status === 429) throw new ProviderError("Embedding provider rate limited", 429);
  if (!response.ok) throw new ProviderError(`Embedding provider failed (${response.status})`);
  const body = (await response.json()) as {
    data: { embedding: number[]; index: number }[];
  };
  return body.data
    .sort((a, b) => a.index - b.index)
    .map((item) => normalize(item.embedding, config.embeddingDimensions));
}

async function ollamaEmbed(texts: string[], signal: AbortSignal): Promise<number[][]> {
  const config = getConfig();
  const response = await fetch(`${config.ollamaBaseUrl}/api/embed`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: config.embeddingModel,
      input: texts,
      keep_alive: "10m",
    }),
    signal,
  });
  if (response.ok) {
    const body = (await response.json()) as { embeddings?: number[][] };
    const embeddings = body.embeddings ?? [];
    if (embeddings.length !== texts.length) {
      throw new ProviderError("Ollama embeddings count mismatch");
    }
    return embeddings.map((embedding) => normalize(embedding, config.embeddingDimensions));
  }

  const results: number[][] = [];
  for (const text of texts) {
    const fallback = await fetch(`${config.ollamaBaseUrl}/api/embeddings`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: config.embeddingModel,
        prompt: text,
        keep_alive: "10m",
      }),
      signal,
    });
    if (!fallback.ok) throw new ProviderError(`Ollama embeddings failed (${fallback.status})`);
    const body = (await fallback.json()) as { embedding: number[] };
    results.push(normalize(body.embedding, config.embeddingDimensions));
  }
  return results;
}

export async function embedTexts(texts: string[]): Promise<number[][]> {
  const config = getConfig();
  const provider = config.embeddingProvider;
  const timeoutMs = Math.max(config.embeddingTimeoutMs, texts.length * 15000);
  return withTimeout((signal) => dispatchEmbed(provider, texts, signal), timeoutMs, "Embedding");
}

function dispatchEmbed(provider: ProviderName, texts: string[], signal: AbortSignal) {
  if (provider === "gemini") return geminiEmbed(texts, signal);
  if (provider === "openai") return openaiEmbed(texts, signal);
  return ollamaEmbed(texts, signal);
}

export async function generateAnswer(prompt: string): Promise<string> {
  const config = getConfig();
  return withTimeout(
    (signal) => dispatchGenerate(config.llmProvider, prompt, signal),
    config.llmTimeoutMs,
    "Generation",
  );
}

function dispatchGenerate(provider: ProviderName, prompt: string, signal: AbortSignal) {
  if (provider === "gemini") return geminiGenerate(prompt, signal);
  if (provider === "openai") return openaiGenerate(prompt, signal);
  return ollamaGenerate(prompt, signal);
}

async function geminiGenerate(prompt: string, signal: AbortSignal): Promise<string> {
  const config = getConfig();
  if (!config.geminiApiKey) {
    throw new ProviderError("GEMINI_API_KEY is not configured", 503);
  }
  const { GoogleGenAI } = await import("@google/genai");
  const client = new GoogleGenAI({ apiKey: config.geminiApiKey });
  const response = await client.models.generateContent({
    model: config.llmModel,
    contents: prompt,
    config: { abortSignal: signal, temperature: 0.2, maxOutputTokens: 500 },
  });
  return response.text ?? "";
}

async function openaiGenerate(prompt: string, signal: AbortSignal): Promise<string> {
  const config = getConfig();
  if (!config.openaiApiKey) {
    throw new ProviderError("OPENAI_API_KEY is not configured", 503);
  }
  const response = await fetch(`${config.openaiBaseUrl.replace(/\/$/, "")}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.openaiApiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: config.llmModel,
      temperature: 0.2,
      max_tokens: 500,
      messages: [{ role: "user", content: prompt }],
    }),
    signal,
  });
  if (response.status === 429) throw new ProviderError("Model provider rate limited", 429);
  if (!response.ok) throw new ProviderError(`Model provider failed (${response.status})`);
  const body = (await response.json()) as {
    choices: { message: { content: string } }[];
  };
  return body.choices[0]?.message.content ?? "";
}

async function ollamaGenerate(prompt: string, signal: AbortSignal): Promise<string> {
  const config = getConfig();
  const response = await fetch(`${config.ollamaBaseUrl}/api/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: config.llmModel,
      prompt,
      stream: false,
      think: false,
      keep_alive: "10m",
      options: { temperature: 0.2, num_predict: 420 },
    }),
    signal,
  });
  if (!response.ok) throw new ProviderError(`Ollama generation failed (${response.status})`);
  const body = (await response.json()) as { response: string };
  return body.response ?? "";
}

export function providerStatus() {
  const config = getConfig();
  return {
    llmProvider: config.llmProvider,
    llmModel: config.llmModel,
    embeddingProvider: config.embeddingProvider,
    embeddingModel: config.embeddingModel,
    llmConfigured:
      config.llmProvider === "ollama" ||
      (config.llmProvider === "gemini" && Boolean(config.geminiApiKey)) ||
      (config.llmProvider === "openai" && Boolean(config.openaiApiKey)),
  };
}
