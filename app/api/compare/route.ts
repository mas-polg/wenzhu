import sharp from "sharp";
import { compareImages } from "../../../lib/analysis/compare";
import { DeepSeekError, type InputPart } from "../../../lib/deepseek";
import { imageTypes, maxImageBytes, roomSchema } from "../../../lib/comparison";

export const runtime = "nodejs";

async function prepareImage(file: File): Promise<InputPart> {
  const source = sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 45_000_000 });
  const metadata = await source.metadata();
  if (!metadata.format || !["jpeg", "png", "webp"].includes(metadata.format)) {
    throw new Error("Unsupported image");
  }
  const bytes = await source.rotate().resize(1600, 1600, { fit: "inside", withoutEnlargement: true })
    .flatten({ background: "#ffffff" }).jpeg({ quality: 83 }).toBuffer();
  return { type: "input_image", image_url: "data:image/jpeg;base64," + bytes.toString("base64"), detail: "high" };
}

function error(message: string, status: number) {
  return Response.json({ error: message }, { status });
}

export async function POST(request: Request) {
  const maxBody = 2 * maxImageBytes + 65536;
  if (Number(request.headers.get("content-length")) > maxBody) return error("照片体积过大，请缩小后重试。", 413);

  let form: FormData;
  try {
    let size = 0;
    const limited = request.body?.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        size += chunk.byteLength;
        if (size > maxBody) return controller.error(new RangeError());
        controller.enqueue(chunk);
      },
    }));
    form = await new Response(limited, { headers: { "content-type": request.headers.get("content-type") ?? "" } }).formData();
  } catch (cause) {
    if (cause instanceof RangeError) return error("照片体积过大，请缩小后重试。", 413);
    return error("上传未完成，请重新选择两张照片。", 400);
  }

  const room = roomSchema.safeParse(form.get("room"));
  const notes = form.get("notes") ?? "";
  const listing = form.get("listing");
  const site = form.get("site");

  if (!room.success || typeof notes !== "string" || notes.length > 300 ||
      !(listing instanceof File) || !(site instanceof File)) {
    return error("请选择房间类型，并上传两张照片。", 400);
  }
  for (const file of [listing, site]) {
    if (!file.size || file.size > maxImageBytes || !imageTypes.includes(file.type)) {
      return error("每张照片须为 10 MB 以内的 JPG、PNG 或 WebP。", 400);
    }
  }

  let images: Awaited<ReturnType<typeof prepareImage>>[];
  try {
    images = await Promise.all([prepareImage(listing), prepareImage(site)]);
  } catch {
    return error("照片无法读取，请重新导出或补拍后再上传。", 422);
  }

  try {
    return Response.json(await compareImages(room.data, notes, images, AbortSignal.timeout(50_000)));
  } catch (failure) {
    if (failure instanceof DeepSeekError) return error(failure.message, failure.status);
    return error("分析未完成，请检查网络后重试。", 502);
  }
}
