import { readdir, readFile, mkdir, copyFile } from "node:fs/promises";
import { join, extname } from "node:path";
import { gzipSync } from "node:zlib";
import { build } from "esbuild";

const formats = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".pdf": "application/pdf",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
  ".wasm": "application/wasm",
};

async function collect(directory, prefix = "") {
  const pairs = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const name = prefix + "/" + entry.name;
    if (name.startsWith("/pdf-runtime/wasm/quickjs-eval.")) continue;
    const child = join(directory, entry.name);
    if (entry.isDirectory()) pairs.push(...await collect(child, name));
    else if (entry.isFile()) pairs.push([name, [formats[extname(name)] || "application/octet-stream", gzipSync(await readFile(child)).toString("base64")]]);
  }
  return pairs;
}

const assets = Object.fromEntries(await collect("out"));
await mkdir("dist/server", { recursive: true });
await mkdir("dist/.openai/drizzle", { recursive: true });
await copyFile(".openai/hosting.json", "dist/.openai/hosting.json");
for (const file of await readdir("beta/drizzle")) {
  await copyFile("beta/drizzle/" + file, "dist/.openai/drizzle/" + file);
}

await build({
  stdin: {
    resolveDir: process.cwd(),
    contents: `
      import app from "./beta/worker";
      const items = ${JSON.stringify(assets)};
      const assets = { async fetch(request) {
        if (request.method !== "GET" && request.method !== "HEAD") return new Response(null, { status: 405 });
        const path = new URL(request.url).pathname;
        const index = path.endsWith("/") ? path + "index.html" : path + "/index.html";
        const entry = items[path] ?? items[index];
        if (!entry) return new Response("Not found", { status: 404 });
        const [type, data] = entry;
        const body = request.method === "HEAD" ? null :
          new Blob([Uint8Array.from(atob(data), char => char.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream("gzip"));
        return new Response(body, { headers: {
          "Content-Type": type,
          "Cache-Control": path.startsWith("/_next/static/") || path.startsWith("/pdf-runtime/") ?
            "public, max-age=604800" : "no-cache",
          "X-Content-Type-Options": "nosniff",
          "Referrer-Policy": "same-origin",
        } });
      } };
      export default { fetch(request, env) { return app.fetch(request, env, assets); } };
    `,
  },
  bundle: true,
  minify: true,
  platform: "browser",
  format: "esm",
  outfile: "dist/server/index.js",
});
