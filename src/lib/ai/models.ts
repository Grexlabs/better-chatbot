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

// Every Kilo model falls back to OVHcloud when the primary route fails.
const backupModel = backupModels["GPT-OSS 120B Free"];

// Ordered fastest-first: the UI defaults to models[0].
// Benchmarked end-to-end (tool calling + reasoning verified on each):
//   lightning ~1.3s, nano-omni ~1.8s, auto/small ~2.5s, ultra ~35s.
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

const visibleProviders = new Set(["kilogateway", "ovh"]);

// The models API returns display labels ("Kilo Gateway", "OVHcloud") and the
// frontend round-trips that same string back as `chatModel.provider`, so we
// have to resolve labels -> internal ids here or every selection silently
// falls back to the default model.
const providerLabelToId: Record<string, string> = {
  "Kilo Gateway": "kilogateway",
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
