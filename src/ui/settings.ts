import type { LlmSettings } from "../core/types.ts";

const KEY = "tool-inkboard-llm-v1";

export const LLM_PRESETS = {
  deepseek: {
    label: "DeepSeek",
    baseUrl: "https://api.deepseek.com",
    model: "deepseek-chat",
    disableThinking: false,
  },
  longcat: {
    label: "LongCat",
    baseUrl: "https://api.longcat.chat/openai/v1",
    model: "LongCat-2.5",
    disableThinking: true,
  },
} as const;

function fromEnv(): LlmSettings {
  const baseUrl = import.meta.env.VITE_LLM_BASE_URL?.trim() ?? "";
  const model = import.meta.env.VITE_LLM_MODEL?.trim() ?? "";
  const apiKey = import.meta.env.VITE_LLM_API_KEY?.trim() ?? "";
  const flag = import.meta.env.VITE_LLM_DISABLE_THINKING;
  const longcat = /longcat/i.test(baseUrl) || /longcat/i.test(model);
  return {
    baseUrl,
    model,
    apiKey,
    disableThinking: flag === "true" || (flag !== "false" && longcat),
  };
}

export function loadLlmSettings(): LlmSettings {
  const env = fromEnv();
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return env;
    const parsed = JSON.parse(raw) as Partial<LlmSettings>;
    return {
      baseUrl: typeof parsed.baseUrl === "string" ? parsed.baseUrl : env.baseUrl,
      model: typeof parsed.model === "string" ? parsed.model : env.model,
      apiKey: typeof parsed.apiKey === "string" ? parsed.apiKey : env.apiKey,
      disableThinking: typeof parsed.disableThinking === "boolean" ? parsed.disableThinking : env.disableThinking,
    };
  } catch {
    return env;
  }
}

export function saveLlmSettings(settings: LlmSettings): void {
  localStorage.setItem(KEY, JSON.stringify(settings));
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
