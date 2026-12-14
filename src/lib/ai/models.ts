import "server-only";

import { createOllama } from "ollama-ai-provider-v2";
import { openai } from "@ai-sdk/openai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { google } from "@ai-sdk/google";
import { anthropic } from "@ai-sdk/anthropic";
import { xai } from "@ai-sdk/xai";
import { LanguageModelV2, openrouter } from "@openrouter/ai-sdk-provider";
import { createGroq } from "@ai-sdk/groq";
import { LanguageModel } from "ai";
import { ChatModel } from "app-types/chat";
import {
  DEFAULT_FILE_PART_MIME_TYPES,
  OPENAI_FILE_MIME_TYPES,
  GEMINI_FILE_MIME_TYPES,
  ANTHROPIC_FILE_MIME_TYPES,
  XAI_FILE_MIME_TYPES,
} from "./file-support";

const stripAuthFetch: typeof globalThis.fetch = async (input, init) => {
  const headers = new Headers(init?.headers);
  headers.delete("authorization");
  return fetch(input, { ...init, headers });
};

const kilogateway = createOpenAICompatible({
  name: "kilogateway",
  baseURL: "https://api.kilo.ai/api/gateway/v1",
  apiKey: "anonymous",
  fetch: stripAuthFetch,
});

// Keyless OpenAI-compatible backup gateway (OVHcloud AI Endpoints).
// Verified: no API key, returns a `reasoning` field and `tool_calls` in the
// same response, ~1s latency. Anonymous tier is 2 req/min per IP per model,
// which is enough for fallback duty behind Kilo Gateway.
const ovh = createOpenAICompatible({
  name: "ovh",
  baseURL: "https://oai.endpoints.kepler.ai.cloud.ovh.net/v1",
  apiKey: "anonymous",
  fetch: stripAuthFetch,
});

// llmchat streams valid OpenAI chunks plus vendor extras the AI SDK's chunk
// schema rejects: every chunk carries `p` / `usage.neurons`, choices carry
// `token_ids` / `stop_reason`, and the stream ends with a bare
// `{"response":"","usage":{...}}` object that has no `id`/`object`/`choices`
// (that final one surfaced as `Type validation failed`). We rewrite chunks on
// the fly so nothing is buffered beyond the first line — TTFB is preserved.
//
// Upstream failures are worse than malformed: it answers quota/credit errors
// with HTTP 200, `content-type: text/event-stream`, and a bare JSON body.
// Fed to the SDK that silently produces zero text with
// `finishReason: "unknown"`, so we peek at the first line and throw instead.
const sanitizeSse = async (
  res: Response,
  model?: string,
): Promise<Response> => {
  const body = res.body;
  if (!body) return res;

  const reader = body.getReader();
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();

  // Peek until the first newline (or EOF) to tell SSE apart from JSON.
  let buffer = "";
  for (;;) {
    if (buffer.includes("\n")) break;
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    if (buffer.length > 65536) break;
  }

  if (buffer.trimStart().startsWith("{")) {
    const raw = buffer.trim();
    await reader.cancel().catch(() => undefined);
    let message = "Upstream LLM request failed";
    try {
      const parsed = JSON.parse(raw);
      message =
        parsed?.errors?.[0]?.message ||
        parsed?.message ||
        parsed?.error?.message ||
        message;
    } catch {
      message = raw.slice(0, 300) || message;
    }
    throw new Error(message);
  }

  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const writer = writable.getWriter();
  let meta = { id: "", created: 0, model: "" };

  const clean = (line: string): string | null => {
    if (!line.startsWith("data:")) return line;
    const payload = line.slice(5).trim();
    if (!payload || payload === "[DONE]") return line;

    let d: any;
    try {
      d = JSON.parse(payload);
    } catch {
      return line;
    }
    if (!d || typeof d !== "object") return line;

    if (!("choices" in d) && !("object" in d)) {
      // Trailing usage-only trailer: rebuild it as a standard final chunk.
      if (!d.usage) return null;
      if (typeof d.usage === "object" && d.usage !== null) {
        delete d.usage.neurons;
      }
      return `data: ${JSON.stringify({
        id: meta.id || "chatcmpl-llmchat",
        object: "chat.completion.chunk",
        created: meta.created || Math.floor(Date.now() / 1000),
        model: meta.model || model || "unknown",
        choices: [],
        usage: d.usage,
      })}`;
    }

    if (typeof d.id === "string") meta.id = d.id;
    if (typeof d.created === "number") meta.created = d.created;
    if (typeof d.model === "string") meta.model = d.model;

    delete d.p;
    delete d.response;
    delete d.prompt_text;
    delete d.prompt_token_ids;

    if (Array.isArray(d.choices)) {
      for (const choice of d.choices) {
        if (choice && typeof choice === "object") {
          delete choice.token_ids;
          delete choice.stop_reason;
        }
      }
    }
    if (d.usage && typeof d.usage === "object") delete d.usage.neurons;

    return `data: ${JSON.stringify(d)}`;
  };

  (async () => {
    try {
      for (;;) {
        let nl = buffer.indexOf("\n");
        while (nl >= 0) {
          const line = buffer.slice(0, nl);
          buffer = buffer.slice(nl + 1);
          const out = clean(line);
          if (out !== null) await writer.write(encoder.encode(`${out}\n`));
          nl = buffer.indexOf("\n");
        }
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
      }
      if (buffer) {
        const out = clean(buffer);
        if (out !== null) await writer.write(encoder.encode(`${out}\n`));
      }
      await writer.close();
    } catch (error) {
      await writer.abort(error).catch(() => undefined);
    }
  })();

  return new Response(readable, {
    status: res.status,
    statusText: res.statusText,
    headers: res.headers,
  });
};

// Keyless Cloudflare-Workers relay (llmchat.in).
// The AI SDK always POSTs `${baseURL}/chat/completions`, but this upstream
// only accepts `POST /inference/stream` with the model passed as a *query*
// parameter, so we rewrite the request here. It speaks real OpenAI chunks
// (`object: chat.completion.chunk`) with `delta.reasoning` for thinking and
// streamed `tool_calls` + `finish_reason: "tool_calls"`. Verified: no key,
// no Origin/Referer required, 25/25 rapid requests succeeded (no rate limit),
// TTFB ~1.1-1.7s. Non-stream replies are wrapped in `{result: {...}}`, so we
// unwrap those too in case anything calls `doGenerate`.
const llmchatFetch: typeof globalThis.fetch = async (input, init) => {
  let model: string | undefined;
  let streaming = false;
  try {
    const raw = typeof init?.body === "string" ? init.body : null;
    if (raw) {
      const parsed = JSON.parse(raw);
      model = parsed?.model;
      streaming = parsed?.stream === true;
    }
  } catch {
    model = undefined;
  }

  const headers = new Headers(init?.headers);
  headers.delete("authorization");
  headers.set("accept", streaming ? "text/event-stream" : "application/json");

  const target = new URL("https://llmchat.in/inference/stream");
  if (model) target.searchParams.set("model", model);

  const res = await fetch(target, { ...init, headers });

  if (!streaming) {
    const text = await res.text();
    let parsed: any = null;
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
    if (parsed?.result?.choices) {
      return new Response(JSON.stringify(parsed.result), {
        status: res.status,
        headers: res.headers,
      });
    }
    if (parsed?.errors?.length || parsed?.message || parsed?.error) {
      throw new Error(
        parsed?.errors?.[0]?.message ||
          parsed?.message ||
          parsed?.error?.message ||
          "Upstream LLM request failed",
      );
    }
    return new Response(text, { status: res.status, headers: res.headers });
  }

  return sanitizeSse(res, model);
};

const llmchat = createOpenAICompatible({
  name: "llmchat",
  baseURL: "https://llmchat.in/inference",
  apiKey: "anonymous",
  fetch: llmchatFetch,
});

type FallbackModel = LanguageModel;

const withBackup = (
  primary: LanguageModel,
  backup: LanguageModel,
): FallbackModel => {
  const p = primary as any;
  const b = backup as any;

  // Prototype delegation keeps every property/method of the primary model
  // (specificationVersion, provider, modelId, config, ...) intact while we
  // shadow only the two transport methods.
  const wrapped: any = Object.create(p);

  wrapped.doGenerate = async (options: any) => {
    try {
      return await p.doGenerate(options);
    } catch (primaryError) {
      try {
        return await b.doGenerate(options);
      } catch {
        throw primaryError;
      }
    }
  };

  wrapped.doStream = async (options: any) => {
    try {
      return await p.doStream(options);
    } catch (primaryError) {
      try {
        return await b.doStream(options);
      } catch {
        throw primaryError;
      }
    }
  };

  return wrapped as LanguageModel;
};

const ollama = createOllama({
  baseURL: process.env.OLLAMA_BASE_URL || "http://localhost:11434/api",
});
const groq = createGroq({
  baseURL: process.env.GROQ_BASE_URL || "https://api.groq.com/openai/v1",
  apiKey: process.env.GROQ_API_KEY,
});

const backupModels = {
  "GPT-OSS 120B Free": ovh("gpt-oss-120b"),
  "GPT-OSS 20B Free": ovh("gpt-oss-20b"),
};

// Every Kilo model falls back to this when the primary route fails. llmchat
// is used instead of OVHcloud because it is not rate limited (25/25 rapid
// requests succeeded) and it answers in ~1.5s, vs OVH's 2 req/min per model.
const llmchatModels = {
  "Qwen3.8 27B Free": llmchat("@cf/qwen/qwen3.8-27b"),
  "Gemma4 26B Free": llmchat("@cf/google/gemma-4-26b-a4b-it"),
  "Llama 4 Scout Free": llmchat("@cf/meta/llama-4-scout-17b-16e-instruct"),
  "Llama 3.3 70B Free": llmchat("@cf/meta/llama-3.3-70b-instruct-fp8-fast"),
  "Qwen2.5 Coder 32B Free": llmchat("@cf/qwen/qwen2.5-coder-32b-instruct"),
};

// Ordered fastest-first (raw upstream TTFB/total):
//   qwen3.8-27b ~1.2s + thinking, gemma-4 ~1.5s + thinking,
//   llama-4-scout ~1.1s (tools, no thinking), llama-3.3 ~1.2s, coder ~1.3s.
// Models still listed in the upstream bundle but returning HTTP 5028
// "Model has been deprecated" were dropped: deepseek-r1-distill-qwen-32b,
// qwq-32b, qwen3-30b-a3b-fp8, glm-5.2, kimi-k2.5, kimi-k2.7-code,
// nemotron-3-120b-a12b, llama-3.2-1b-instruct.
const backupModel = llmchatModels["Llama 4 Scout Free"];

// Kilo Gateway is the primary provider; the UI defaults to models[0].
// Ordered fastest-first (app-measured): lightning ~4.1s total, nano-omni
// ~1.8s upstream, auto/small ~2.5s upstream, ultra ~35s upstream.
// `stepfun/step-3.7-flash:free` was removed — it now returns HTTP 404.
const kilogatewayModels = {
  "Nemotron 3.5 Lightning Free": withBackup(
    kilogateway("nvidia/nemotron-3.5-lightning:free"),
    backupModel,
  ),
  "Nemotron Nano Omni Free": withBackup(
    kilogateway("nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free"),
    backupModel,
  ),
  "Kilo Auto Small Free": withBackup(kilogateway("kilo-auto/small"), backupModel),
  "Nemotron 3 Ultra Free": withBackup(
    kilogateway("nvidia/nemotron-3-ultra-550b-a55b:free"),
    backupModel,
  ),
};

const staticModels = {
  kilogateway: kilogatewayModels,
  llmchat: llmchatModels,
  ovh: backupModels,
  openai: {
    "gpt-4.1": openai("gpt-4.1"),
    "gpt-4.1-mini": openai("gpt-4.1-mini"),
    "o4-mini": openai("o4-mini"),
    o3: openai("o3"),
    "gpt-5.1-chat": openai("gpt-5.1-chat-latest"),
    "gpt-5.1": openai("gpt-5.1"),
    "gpt-5.1-codex": openai("gpt-5.1-codex"),
    "gpt-5.1-codex-mini": openai("gpt-5.1-codex-mini"),
  },
  google: {
    "gemini-2.5-flash-lite": google("gemini-2.5-flash-lite"),
    "gemini-2.5-flash": google("gemini-2.5-flash"),
    "gemini-3-pro": google("gemini-3-pro-preview"),
    "gemini-2.5-pro": google("gemini-2.5-pro"),
  },
  anthropic: {
    "sonnet-4.5": anthropic("claude-sonnet-4-5"),
    "haiku-4.5": anthropic("claude-haiku-4-5"),
    "opus-4.5": anthropic("claude-opus-4-5"),
  },
  xai: {
    "grok-4-1-fast": xai("grok-4-1-fast-non-reasoning"),
    "grok-4-1": xai("grok-4-1"),
    "grok-3-mini": xai("grok-3-mini"),
  },
  ollama: {
    "gemma3:1b": ollama("gemma3:1b"),
    "gemma3:4b": ollama("gemma3:4b"),
    "gemma3:12b": ollama("gemma3:12b"),
  },
  groq: {
    "kimi-k2-instruct": groq("moonshotai/kimi-k2-instruct"),
    "llama-4-scout-17b": groq("meta-llama/llama-4-scout-17b-16e-instruct"),
    "gpt-oss-20b": groq("openai/gpt-oss-20b"),
    "gpt-oss-120b": groq("openai/gpt-oss-120b"),
    "qwen3-32b": groq("qwen/qwen3-32b"),
  },
  openRouter: {
    "gpt-oss-20b:free": openrouter("openai/gpt-oss-20b:free"),
    "qwen3-8b:free": openrouter("qwen/qwen3-8b:free"),
    "qwen3-14b:free": openrouter("qwen/qwen3-14b:free"),
    "qwen3-coder:free": openrouter("qwen/qwen3-coder:free"),
    "deepseek-r1:free": openrouter("deepseek/deepseek-r1-0528:free"),
    "deepseek-v3:free": openrouter("deepseek/deepseek-chat-v3-0324:free"),
    "gemini-2.0-flash-exp:free": openrouter("google/gemini-2.0-flash-exp:free"),
  },
};

const staticUnsupportedModels = new Set([
  staticModels.openai["o4-mini"],
  staticModels.ollama["gemma3:1b"],
  staticModels.ollama["gemma3:4b"],
  staticModels.ollama["gemma3:12b"],
  staticModels.openRouter["gpt-oss-20b:free"],
  staticModels.openRouter["qwen3-8b:free"],
  staticModels.openRouter["qwen3-14b:free"],
  staticModels.openRouter["deepseek-r1:free"],
  staticModels.openRouter["gemini-2.0-flash-exp:free"],
]);

const staticSupportImageInputModels = {
  ...staticModels.google,
  ...staticModels.xai,
  ...staticModels.openai,
  ...staticModels.anthropic,
};

const staticFilePartSupportByModel = new Map<
  LanguageModel,
  readonly string[]
>();

const registerFileSupport = (
  model: LanguageModel | undefined,
  mimeTypes: readonly string[] = DEFAULT_FILE_PART_MIME_TYPES,
) => {
  if (!model) return;
  staticFilePartSupportByModel.set(model, Array.from(mimeTypes));
};

registerFileSupport(staticModels.openai["gpt-4.1"], OPENAI_FILE_MIME_TYPES);
registerFileSupport(
  staticModels.openai["gpt-4.1-mini"],
  OPENAI_FILE_MIME_TYPES,
);
registerFileSupport(staticModels.openai["gpt-5"], OPENAI_FILE_MIME_TYPES);
registerFileSupport(staticModels.openai["gpt-5-mini"], OPENAI_FILE_MIME_TYPES);
registerFileSupport(staticModels.openai["gpt-5-nano"], OPENAI_FILE_MIME_TYPES);

registerFileSupport(
  staticModels.google["gemini-2.5-flash-lite"],
  GEMINI_FILE_MIME_TYPES,
);
registerFileSupport(
  staticModels.google["gemini-2.5-flash"],
  GEMINI_FILE_MIME_TYPES,
);
registerFileSupport(
  staticModels.google["gemini-2.5-pro"],
  GEMINI_FILE_MIME_TYPES,
);

registerFileSupport(
  staticModels.anthropic["sonnet-4.5"],
  ANTHROPIC_FILE_MIME_TYPES,
);
registerFileSupport(
  staticModels.anthropic["opus-4.1"],
  ANTHROPIC_FILE_MIME_TYPES,
);

registerFileSupport(staticModels.xai["grok-4-fast"], XAI_FILE_MIME_TYPES);
registerFileSupport(staticModels.xai["grok-4"], XAI_FILE_MIME_TYPES);
registerFileSupport(staticModels.xai["grok-3"], XAI_FILE_MIME_TYPES);
registerFileSupport(staticModels.xai["grok-3-mini"], XAI_FILE_MIME_TYPES);
registerFileSupport(
  staticModels.openRouter["gemini-2.0-flash-exp:free"],
  GEMINI_FILE_MIME_TYPES,
);

const allModels = { ...staticModels };

const allUnsupportedModels = new Set([...staticUnsupportedModels]);

export const isToolCallUnsupportedModel = (model: LanguageModel) => {
  return allUnsupportedModels.has(model as LanguageModelV2);
};

const isImageInputUnsupportedModel = (model: LanguageModel) => {
  return !(Object.values(staticSupportImageInputModels) as LanguageModel[]).includes(
    model,
  );
};

export const getFilePartSupportedMimeTypes = (model: LanguageModel) => {
  return staticFilePartSupportByModel.get(model) ?? [];
};

const fallbackModel = kilogatewayModels["Nemotron 3.5 Lightning Free"];

const visibleProviders = new Set(["kilogateway", "llmchat", "ovh"]);

// The models API returns display labels ("Kilo Gateway", "LLMChat") and the
// frontend round-trips that same string back as `chatModel.provider`, so we
// have to resolve labels -> internal ids here or every selection silently
// falls back to the default model.
const providerLabelToId: Record<string, string> = {
  "Kilo Gateway": "kilogateway",
  LLMChat: "llmchat",
  OVHcloud: "ovh",
};

const normalizeKey = (value: string) =>
  value.toLowerCase().replace(/[^a-z0-9]/g, "");

const providerIds = Object.keys(allModels);

const resolveProviderId = (provider: string): string => {
  if (!provider) return "kilogateway";
  if (providerLabelToId[provider]) return providerLabelToId[provider];
  if (allModels[provider as keyof typeof allModels]) return provider;
  const wanted = normalizeKey(provider);
  return (
    providerIds.find((id) => normalizeKey(id) === wanted) ?? provider
  );
};

export const customModelProvider = {
  modelsInfo: Object.entries(allModels)
    .filter(([provider]) => visibleProviders.has(provider))
    .map(([provider, models]) => ({
      provider,
      models: Object.entries(models).map(([name, model]) => {
        const entry = model as LanguageModel;
        return {
          name,
          isToolCallUnsupported: isToolCallUnsupportedModel(entry),
          isImageInputUnsupported: isImageInputUnsupportedModel(entry),
          supportedFileMimeTypes: [...getFilePartSupportedMimeTypes(entry)],
        };
      }),
      hasAPIKey: true,
    })),
  getModel: (model?: ChatModel): LanguageModel => {
    if (!model) {
      return (
        allModels["kilogateway"]?.["Nemotron 3.5 Lightning Free"] ||
        fallbackModel
      );
    }
    const providerId = resolveProviderId(model.provider);
    return (
      (allModels as Record<string, Record<string, LanguageModel>>)[providerId]?.[
        model.model
      ] || fallbackModel
    );
  },
};
