import { contractFileTypes, maxContractBytes, maxContractPages } from "../../../../lib/contract";
import { ContractInputError, extractContract } from "../../../../lib/contract-extraction";
import { DeepSeekError } from "../../../../lib/deepseek";
import { boundedBody } from "../../../../lib/request-body";

export const runtime = "nodejs";

export async function POST(request: Request) {
  let body: FormData;
  try {
    body = await (await boundedBody(request, maxContractBytes + 65536)).formData();
  } catch (error) {
    return Response.json({ error: error instanceof RangeError ? "合同文件合计不得超过 12 MB。" : "上传未完成，请重新选取文件。" }, { status: 400 });
  }
  const files = body.getAll("files");
  if (!files.length || files.length > maxContractPages ||
      !files.every((file): file is File => file instanceof File && file.size > 0 && contractFileTypes.includes(file.type))) {
    return Response.json({ error: "请选择一份 PDF，或最多八张 JPG、PNG、WebP 照片。" }, { status: 400 });
  }
  if ((files.some(file => file.type === "application/pdf") && files.length !== 1) ||
      files.reduce((size, file) => size + file.size, 0) > maxContractBytes) {
    return Response.json({ error: "请单独上传 PDF，或一起上传照片。文件合计不得超过 12 MB。" }, { status: 400 });
  }

  try {
    const pages = await extractContract(files, AbortSignal.any([request.signal, AbortSignal.timeout(85_000)]));
    return Response.json({ pages });
  } catch (error) {
    if (error instanceof DeepSeekError) return Response.json({ error: error.message }, { status: error.status });
    if (error instanceof ContractInputError) return Response.json({ error: error.message }, { status: 422 });
    return Response.json({ error: "无法读取合同。请检查文件是否损坏或加密，重新导出或上传清晰照片。" }, { status: 422 });
  }
}
