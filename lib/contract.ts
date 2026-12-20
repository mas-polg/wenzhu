import { z } from "zod";

export const maxContractPages = 8;
export const maxContractBytes = 12 * 1024 * 1024;
export const maxPageText = 6500;
export const contractFileTypes = ["application/pdf", "image/jpeg", "image/png", "image/webp"];
export const unknownClause = "未识别到";

export const clauseTopics = ["租金", "押金及返还", "租赁期限", "付款方式", "维修责任", "费用承担", "续租及提前退租", "违约责任"] as const;
const clauseTopic = z.enum(clauseTopics);
const levels = ["需重点确认", "建议确认", "未发现明显问题", "无法判断"] as const;

export const contractPage = z.object({
  text: z.string().max(maxPageText),
  source: z.enum(["pdf", "ocr", "manual"]),
  warning: z.string().nullable(),
});

export const contractReviewInput = z.object({
  pages: z.array(contractPage).min(1).max(maxContractPages),
  incomplete: z.boolean(),
});

const citation = z.object({ page: z.number().int(), quote: z.string() });

export const contractReportSchema = z.object({
  clauses: z.array(z.object({
    topic: clauseTopic,
    evidence: z.array(citation),
    explanation: z.string(),
    level: z.enum(levels),
    reason: z.string(),
    question: z.string(),
  })),
});

export type ContractPage = z.infer<typeof contractPage>;
export type ContractReport = z.infer<typeof contractReportSchema>;
export type ContractRecord = {
  id: string;
  propertyId?: string;
  savedAt?: number;
  property: string;
  filenames: string[];
  pages: ContractPage[];
  incomplete: boolean;
  report: ContractReport;
  checked: string[];
};

export function pageCountWarning(pages: ContractPage[]) {
  const mismatch = pages.some((page, index) => {
    const markers = Array.from(page.text.matchAll(/第\s*(\d+)\s*页\s*(?:[／/,，]\s*)?共\s*(\d+)\s*页/g));
    return markers.some(([, current, total]) => Number(current) !== index + 1 || Number(total) !== pages.length);
  });
  return mismatch ? "识别到的页码与上传顺序或总页数不符，请检查是否缺页或顺序有误。" : "";
}
