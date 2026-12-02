import { LIBRARY } from "../assets/library.ts";
import type { LlmSettings } from "./types.ts";

export function chatCompletionsUrl(baseUrl: string): string {
  let base = baseUrl.trim().replace(/\/+$/, "");
  if (!base) throw new Error("缺少接口地址");
  if (base.endsWith("/chat/completions")) return base;
  if (/longcat\.chat/i.test(base) && !/\/v1(\/|$)/.test(base)) {
    base = `${base}/v1`;
  }
  return `${base}/chat/completions`;
}

export function shouldDisableThinking(settings: LlmSettings): boolean {
  if (settings.disableThinking) return true;
  return /longcat/i.test(settings.baseUrl) || /longcat/i.test(settings.model);
}

export function assetCatalog(): string {
  return LIBRARY.filter((asset) => asset.id !== "label")
    .map((asset) => {
      const words = asset.keywords.filter((word) => /[\u4e00-\u9fff]/.test(word) && word !== asset.name).slice(0, 3);
      const extra = words.length ? `：${words.join("/")}` : "";
      return `${asset.id}（${asset.name}${extra}）`;
    })
    .join("、");
}

export interface ChatMessage {
  role: "system" | "user";
  content: string;
}

export function buildChatBody(settings: LlmSettings, messages: ChatMessage[], maxTokens: number) {
  const body: Record<string, unknown> = {
    model: settings.model,
    messages,
    temperature: 0.3,
    max_tokens: maxTokens,
  };
  if (shouldDisableThinking(settings)) {
    body.thinking = { type: "disabled" };
  }
  return body;
}

export function extractMessageContent(payload: unknown): string {
  if (!payload || typeof payload !== "object") return "";
  const choices = (payload as { choices?: unknown }).choices;
  if (!Array.isArray(choices) || !choices[0] || typeof choices[0] !== "object") return "";
  const message = (choices[0] as { message?: unknown }).message;
  if (!message || typeof message !== "object") return "";
  const content = (message as { content?: unknown }).content;
  return typeof content === "string" ? content : "";
}

export function parseModelJson(content: string): unknown {
  const trimmed = content.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/);
  const raw = fenced?.[1] ?? trimmed;
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("模型没有返回 JSON");
  return JSON.parse(raw.slice(start, end + 1)) as unknown;
}

export async function completeChat(settings: LlmSettings, messages: ChatMessage[], maxTokens: number): Promise<string> {
  if (!settings.apiKey.trim()) throw new Error("没有 API 密钥");
  const response = await fetch(chatCompletionsUrl(settings.baseUrl), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${settings.apiKey}`,
    },
    body: JSON.stringify(buildChatBody(settings, messages, maxTokens)),
    signal: AbortSignal.timeout(45_000),
  });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`模型接口 ${response.status}：${text.slice(0, 180)}`);
  }
  let payload: unknown;
  try {
    payload = JSON.parse(text) as unknown;
  } catch {
    throw new Error("模型接口没有返回 JSON");
  }
  const content = extractMessageContent(payload).trim();
  if (!content) {
    throw new Error("模型返回了空内容。LongCat 需要关闭思考模式后再调用。");
  }
  return content;
}
