import { createRequire } from "node:module";
import path from "node:path";
import { createCanvas } from "@napi-rs/canvas";
import sharp from "sharp";
import { readContractPhoto } from "./analysis/ocr";
import { maxContractPages, maxPageText, type ContractPage } from "./contract";
import { DeepSeekError } from "./deepseek";

type PageInput = { text: string } | { image: Buffer };
export class ContractInputError extends Error {}

async function pdfPages(file: File): Promise<PageInput[]> {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const resolve = createRequire(path.join(process.cwd(), "package.json")).resolve;
  const root = path.dirname(resolve("pdfjs-dist/package.json"));
  const task = getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    cMapUrl: path.join(root, "cmaps") + path.sep,
    cMapPacked: true,
    standardFontDataUrl: path.join(root, "standard_fonts") + path.sep,
    wasmUrl: path.join(root, "wasm") + path.sep,
    useSystemFonts: true,
  });
  try {
    const document = await task.promise;
    if (document.numPages > maxContractPages) {
      throw new ContractInputError(`一次最多审查 ${maxContractPages} 页，请缩小范围后重新上传。`);
    }
    const pages: PageInput[] = [];
    for (let number = 1; number <= document.numPages; number++) {
      const page = await document.getPage(number);
      const content = await page.getTextContent();
      const text = content.items.flatMap(item => "str" in item ? [item.str, item.hasEOL ? "\n" : ""] : []).join("").trim();
      if (text.replace(/\s/g, "").length >= 40 && !text.includes("\uFFFD")) {
        pages.push({ text });
      } else {
        const natural = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: 2400 / Math.max(natural.width, natural.height) });
        const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
        await page.render({ canvas: canvas as unknown as HTMLCanvasElement, viewport }).promise;
        pages.push({ image: canvas.toBuffer("image/jpeg") });
      }
      page.cleanup();
    }
    return pages;
  } finally {
    await task.destroy();
  }
}

async function photoPage(file: File): Promise<PageInput> {
  const image = sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 45_000_000 });
  const { format } = await image.metadata();
  if (!format || !["jpeg", "png", "webp"].includes(format)) throw new ContractInputError("照片格式无法识别，请重新导出为 JPG、PNG 或 WebP。");
  return { image: await image.rotate().resize(2400, 2400, { fit: "inside", withoutEnlargement: true })
    .flatten({ background: "#ffffff" }).jpeg({ quality: 87 }).toBuffer() };
}

export async function extractContract(files: File[], signal: AbortSignal): Promise<ContractPage[]> {
  const inputs = files[0].type === "application/pdf" ? await pdfPages(files[0]) : await Promise.all(files.map(photoPage));
  const pages: ContractPage[] = [];
  for (let offset = 0; offset < inputs.length; offset += 3) {
    const batch = await Promise.all(inputs.slice(offset, offset + 3).map(async (input): Promise<ContractPage> => {
      if ("text" in input) {
        return { text: input.text.slice(0, maxPageText), source: "pdf",
          warning: input.text.length > maxPageText ? "本页文字超过处理上限，请精简或拆分后补传。" : null };
      }
      try {
        return await readContractPhoto(input.image.toString("base64"), signal);
      } catch (error) {
        if (error instanceof DeepSeekError && ([503].includes(error.status) || /密钥|余额/.test(error.message))) throw error;
        return { text: "", source: "manual", warning: "本页自动识别未完成，请补拍或手动录入原文。" };
      }
    }));
    pages.push(...batch);
  }
  return pages;
}
