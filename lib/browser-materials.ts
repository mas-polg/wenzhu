import { maxContractPages, maxPageText, type ContractPage } from "./contract";

const imageLimit = 2 * 1024 * 1024;

async function jpegFile(canvas: HTMLCanvasElement, name: string) {
  for (const quality of [0.86, 0.72, 0.55]) {
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/jpeg", quality));
    if (blob && blob.size <= imageLimit) return new File([blob], name + ".jpg", { type: "image/jpeg" });
  }
  throw new Error("图片处理后的体积过大，请缩小图片后重试。");
}

export async function prepareBrowserImage(file: File, maxSide: number) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 12 * 1024 * 1024) {
    throw new Error("请选择支持的 JPG、PNG 或 WebP 图片。");
  }
  let image;
  try {
    image = await createImageBitmap(file);
  } catch {
    throw new Error("图片无法读取，请重新导出后重试。");
  }
  try {
    if (image.height * image.width > 45_000_000) throw new Error("图片像素过多，请缩小后重试。");
    const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("浏览器无法处理图片。");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await jpegFile(canvas, "photo");
  } finally {
    image.close();
  }
}

async function recognize(page: File): Promise<ContractPage> {
  const form = new FormData();
  form.append("page", page);
  const response = await fetch("/api/contracts/ocr", { method: "POST", body: form });
  const result = await response.json();
  if (!response.ok) {
    if (response.status === 401 || response.status === 429 || response.status === 503) {
      throw new Error(result.error);
    }
    return { text: "", source: "manual", warning: "本页自动识别未完成，请补拍或手动录入原文。" };
  }
  return result;
}

export async function extractBrowserContract(files: File[]): Promise<{ pages: ContractPage[] }> {
  if (files[0].type !== "application/pdf") {
    const pages: ContractPage[] = [];
    for (const file of files) pages.push(await recognize(await prepareBrowserImage(file, 2400)));
    return { pages };
  }

  const pdf = await import("pdfjs-dist");
  pdf.GlobalWorkerOptions.workerSrc = "/pdf-runtime/pdf.worker.min.mjs";
  const assetRoot = window.location.origin + "/pdf-runtime/";
  const task = pdf.getDocument({
    data: new Uint8Array(await files[0].arrayBuffer()),
    cMapUrl: assetRoot + "cmaps/", cMapPacked: true,
    standardFontDataUrl: assetRoot + "standard_fonts/", wasmUrl: assetRoot + "wasm/",
  });
  try {
    const doc = await task.promise;
    if (doc.numPages > maxContractPages) throw new Error(`一次最多审查 ${maxContractPages} 页，请缩小范围后重新上传。`);
    const pages: ContractPage[] = [];
    for (let number = 1; number <= doc.numPages; number++) {
      const page = await doc.getPage(number);
      const content = await page.getTextContent();
      const text = content.items.flatMap(item => "str" in item ? [item.str, item.hasEOL ? "\n" : ""] : []).join("").trim();
      if (text.replace(/\s/g, "").length >= 40 && !text.includes("\uFFFD")) {
        pages.push({ text: text.slice(0, maxPageText), source: "pdf",
          warning: text.length > maxPageText ? "本页文字超过处理上限，请拆分后补传。" : null });
      } else {
        const natural = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: 2400 / Math.max(natural.width, natural.height) });
        const canvas = document.createElement("canvas");
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        await page.render({ canvas, viewport }).promise;
        pages.push(await recognize(await jpegFile(canvas, `page-${number}`)));
      }
      page.cleanup();
    }
    return { pages };
  } finally {
    await task.destroy();
  }
}
