import { z } from "zod";

export class DeepSeekError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export type InputPart =
  | { type: "input_text"; text: string }
  | { type: "input_image"; image_url: string; detail: "high" };

export type DeepSeekConfig = { DEEPSEEK_API_KEY?: string; DEEPSEEK_VISION_MODEL?: string };

export async function readDeepSeek<T extends z.ZodType>(
  name: string, schema: T, instructions: string, content: InputPart[],
  signal: AbortSignal, maxOutputTokens = 4500, config?: DeepSeekConfig,
): Promise<z.output<T>> {
  const settings = config ?? process.env;
  const key = settings.DEEPSEEK_API_KEY;
  if (!key) throw new DeepSeekError(503, "尚未配置分析服务，请配置 DeepSeek 密钥后重试。");

  const response = await fetch("https://api.deepseek.com/responses", {
    method: "POST",
    headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
    signal,
    body: JSON.stringify({
      model: settings.DEEPSEEK_VISION_MODEL || "deepseek-flash",
      reasoning: { effort: "none" },
      max_output_tokens: maxOutputTokens,
      instructions,
      input: [{ type: "message", role: "user", content }],
      text: { format: { type: "json_schema", name, strict: true, schema: z.toJSONSchema(schema) } },
    }),
  });
  if (response.status === 401) throw new DeepSeekError(502, "DeepSeek 密钥无效，请检查服务配置。");
  if (response.status === 402) throw new DeepSeekError(502, "DeepSeek 账户余额不足，请充值后重试。");
  if (response.status === 429) throw new DeepSeekError(503, "DeepSeek 请求过于频繁，请稍后重试。");
  if (!response.ok) {
    console.error("DeepSeek request failed", name, response.status);
    throw new DeepSeekError(502, "分析服务暂不可用，请稍后重试。");
  }
  const result: { status?: string; output?: { content?: { type: string; text?: string }[] }[] } = await response.json();
  const output = result.output?.flatMap(item => item.content ?? []).find(item => item.type === "output_text");
  if (result.status === "completed" && output?.text) {
    try {
      const parsed = schema.safeParse(JSON.parse(output.text));
      if (parsed.success) return parsed.data;
    } catch {
      // Missing or malformed output follows the same retry path as an incomplete response.
    }
  }
  throw new DeepSeekError(502, "分析服务没有返回完整结果，请重试。");
}
