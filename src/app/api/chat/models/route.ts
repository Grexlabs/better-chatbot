import { customModelProvider } from "lib/ai/models";

const PROVIDER_LABELS: Record<string, string> = {
  kilogateway: "Kilo Gateway",
  llmchat: "LLMChat",
  ovh: "OVHcloud",
};

export const GET = async () => {
  return Response.json(
    customModelProvider.modelsInfo
      .sort((a, b) => {
        if (a.hasAPIKey && !b.hasAPIKey) return -1;
        if (!a.hasAPIKey && b.hasAPIKey) return 1;
        return 0;
      })
      .map(({ provider, ...rest }) => ({
        provider: PROVIDER_LABELS[provider] ?? provider,
        ...rest,
      })),
  );
};
