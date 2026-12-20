import { compareImages } from "../lib/analysis/compare";
import { readListing } from "../lib/analysis/listing";
import { readContractPhoto } from "../lib/analysis/ocr";
import { extractRequirements } from "../lib/analysis/requirements";
import { reviewContract } from "../lib/analysis/review";
import { roomSchema } from "../lib/comparison";
import { DeepSeekError, type DeepSeekConfig } from "../lib/deepseek";
import { boundedBody } from "../lib/request-body";

type Statement = {
  bind(...values: Array<string | number>): Statement;
  first<T>(): Promise<T | null>;
  run(): Promise<unknown>;
};
type Env = DeepSeekConfig & {
  BETA_INVITE_CODE?: string;
  DB: { prepare(sql: string): Statement };
  ASSETS: { fetch(request: Request): Promise<Response> };
};

const cookie = "__Host-wenzhu-beta";
const sessionSeconds = 7 * 24 * 60 * 60;
const maxImage = 2 * 1024 * 1024;
const encoder = new TextEncoder();
const routes = ["/api/compare", "/api/match/requirements", "/api/match/listing", "/api/contracts/ocr", "/api/contracts/review"];

function reply(error: string, status: number) {
  return Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
}

async function digest(value: string) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value)));
}

function hex(bytes: Uint8Array) {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
}

async function checkCode(input: string, expected: string) {
  const [left, right] = await Promise.all([digest(input), digest(expected)]);
  let mismatch = 0;
  for (let index = 0; index < left.length; index++) mismatch |= left[index] ^ right[index];
  return mismatch === 0;
}

async function sessionHash(request: Request) {
  const value = request.headers.get("Cookie")?.split(";").map(item => item.trim())
    .find(item => item.startsWith(cookie + "="))?.slice(cookie.length + 1);
  return value && /^[0-9a-f]{64}$/.test(value) ? hex(await digest(value)) : null;
}

function setCookie(value: string, ttl: number) {
  return `${cookie}=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${ttl}`;
}

function redirect(request: Request, path: string, session?: string) {
  const headers = new Headers({ Location: new URL(path, request.url).href, "Cache-Control": "no-store" });
  if (session !== undefined) headers.set("Set-Cookie", setCookie(session, session ? sessionSeconds : 0));
  return new Response(null, { status: 303, headers });
}

async function login(request: Request, env: Env) {
  if (!env.BETA_INVITE_CODE || !env.DEEPSEEK_API_KEY) return reply("内测服务暂未完成配置。", 503);
  let code: FormDataEntryValue | null;
  try {
    code = (await (await boundedBody(request, 2048)).formData()).get("invite");
  } catch {
    return reply("无法读取邀请码。", 400);
  }
  if (typeof code !== "string" || code.length > 80 || !(await checkCode(code.trim().toUpperCase(), env.BETA_INVITE_CODE))) {
    return redirect(request, "/?invite=invalid");
  }
  const now = Date.now();
  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  await env.DB.prepare("DELETE FROM beta_sessions WHERE expires_at <= ?").bind(now).run();
  await env.DB.prepare("INSERT INTO beta_sessions (token_hash, expires_at) VALUES (?, ?)")
    .bind(hex(await digest(token)), now + sessionSeconds * 1000).run();
  return redirect(request, "/", token);
}

async function usageAllowed(env: Env, cost: number) {
  const day = new Date().toISOString().slice(0, 10);
  const data = await env.DB.prepare(
    "INSERT INTO beta_daily_usage (day, requests) VALUES (?, ?) ON CONFLICT(day) DO UPDATE SET requests = requests + excluded.requests WHERE requests + excluded.requests <= 100 RETURNING requests",
  ).bind(day, cost).first<{ requests: number }>();
  return !!data;
}

function file(value: FormDataEntryValue | null): value is File {
  return value instanceof File && value.type === "image/jpeg" && value.size >= 4 && value.size <= maxImage;
}

async function jpeg(image: File) {
  const bytes = new Uint8Array(await image.arrayBuffer());
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) throw new RangeError();
  let raw = "";
  for (let offset = 0; offset < bytes.length; offset += 8192) raw += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  return btoa(raw);
}

async function analyze(request: Request, env: Env, path: string) {
  if (!env.DEEPSEEK_API_KEY) return reply("内测分析服务尚未配置。", 503);
  if (path === "/api/match/requirements" || path === "/api/contracts/review") {
    if (!(await usageAllowed(env, 1))) return reply("内测今天的分析额度已用完。", 429);
    const response = await (path === "/api/match/requirements" ? extractRequirements(request, env) : reviewContract(request, env));
    response.headers.set("Cache-Control", "no-store");
    return response;
  }

  const multipart = await (await boundedBody(request, 2 * maxImage + 65536)).formData();
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(60_000)]);
  if (path === "/api/compare") {
    const room = roomSchema.safeParse(multipart.get("room"));
    const notes = multipart.get("notes") ?? "";
    const listing = multipart.get("listing");
    const site = multipart.get("site");
    if (!room.success || typeof notes !== "string" || notes.length > 300 || !file(listing) || !file(site)) {
      return reply("请提供同一房间的两张已处理照片。", 400);
    }
    const images = await Promise.all([listing, site].map(async image => ({
      type: "input_image" as const, image_url: "data:image/jpeg;base64," + await jpeg(image), detail: "high" as const,
    })));
    if (!(await usageAllowed(env, 1))) return reply("内测今天的分析额度已用完。", 429);
    return Response.json(await compareImages(room.data, notes, images, signal, env), { headers: { "Cache-Control": "no-store" } });
  }
  const image = multipart.get(path === "/api/match/listing" ? "screenshot" : "page");
  if (!file(image)) return reply("图片无法读取，请重新选择。", 400);
  const encoded = await jpeg(image);
  if (!(await usageAllowed(env, 1))) return reply("内测今天的分析额度已用完。", 429);
  const data = path === "/api/match/listing" ? await readListing(encoded, signal, env) : await readContractPhoto(encoded, signal, env);
  return Response.json(data, { headers: { "Cache-Control": "no-store" } });
}

export default {
  async fetch(request: Request, env: Env, assets = env.ASSETS): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/$/, "") || "/";
    const isApi = path.startsWith("/api/") || path.startsWith("/__beta/");
    if (!isApi) return assets.fetch(request);
    if (request.method === "POST" && request.headers.get("Origin") !== url.origin) return reply("请求来源无效。", 403);
    try {
      if (path === "/__beta/login" && request.method === "POST") return await login(request, env);
      const hash = await sessionHash(request);
      const active = hash && await env.DB.prepare("SELECT 1 FROM beta_sessions WHERE token_hash = ? AND expires_at > ?")
        .bind(hash, Date.now()).first();
      if (path === "/__beta/session" && request.method === "GET") {
        return Response.json({ active: !!active }, { headers: { "Cache-Control": "no-store" } });
      }
      if (!active) return reply("请先输入邀请码，或重新进入内测。", 401);
      if (path === "/__beta/logout" && request.method === "POST") {
        await env.DB.prepare("DELETE FROM beta_sessions WHERE token_hash = ?").bind(hash).run();
        return redirect(request, "/", "");
      }
      if (!routes.includes(path)) return reply("入口不存在。", 404);
      if (request.method !== "POST") return reply("请求方式不受支持。", 405);
      return await analyze(request, env, path);
    } catch (error) {
      if (error instanceof DeepSeekError) return reply(error.message, error.status);
      if (error instanceof RangeError) return reply("图片或请求超出处理范围。", 422);
      return reply("内测服务暂时无法处理请求，请重试。", 502);
    }
  },
};
