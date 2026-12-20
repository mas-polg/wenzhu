import sharp from "sharp";
import { boundedBody } from "../../../../lib/request-body";
import { DeepSeekError } from "../../../../lib/deepseek";
import { readListing } from "../../../../lib/analysis/listing";
import { imageTypes, maxImageBytes } from "../../../../lib/comparison";

export const runtime = "nodejs";

export async function POST(request: Request) {
  let screenshot;
  try {
    const body = await (await boundedBody(request, maxImageBytes + 65536)).formData();
    screenshot = body.get("screenshot");
  } catch {
    return Response.json({ error: "截图上传未完成，请检查文件大小后重试。" }, { status: 400 });
  }
  if (!(screenshot instanceof File) || !screenshot.size || screenshot.size > maxImageBytes || !imageTypes.includes(screenshot.type)) {
    return Response.json({ error: "请选择一张不超过 10 MB 的 JPG、PNG 或 WebP 截图。" }, { status: 400 });
  }

  let bytes: Buffer;
  try {
    const image = sharp(Buffer.from(await screenshot.arrayBuffer()), { limitInputPixels: 45_000_000 });
    const { format } = await image.metadata();
    if (!format || !["jpeg", "png", "webp"].includes(format)) throw new Error("unsupported");
    bytes = await image.rotate().resize(2200, 3500, { fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" }).jpeg({ quality: 88 }).toBuffer();
  } catch {
    return Response.json({ error: "截图无法读取，请重新导出后上传。" }, { status: 422 });
  }

  try {
    return Response.json(await readListing(bytes.toString("base64"), AbortSignal.any([request.signal, AbortSignal.timeout(45_000)])));
  } catch (error) {
    if (error instanceof DeepSeekError) return Response.json({ error: error.message }, { status: error.status });
    return Response.json({ error: "截图识别未完成，请重试或手动录入。" }, { status: 502 });
  }
}
