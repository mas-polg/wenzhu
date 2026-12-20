import { z } from "zod";

export const rooms = ["卧室", "客厅", "厨房", "卫生间", "其他"] as const;
export const roomSchema = z.enum(rooms);
export const maxImageBytes = 10 * 1024 * 1024;
export const imageTypes = ["image/jpeg", "image/png", "image/webp"];

export const reportSchema = z.object({
  status: z.enum(["consistent", "differences", "uncertain"]),
  summary: z.string(),
  retake: z.string().nullable(),
  findings: z.array(z.object({
    kind: z.enum(["difference", "uncertain"]),
    category: z.string(),
    observation: z.string(),
    listingEvidence: z.string(),
   siteEvidence: z.string(),
    confidence: z.enum(["high", "medium", "low"]),
    question: z.string(),
  })),
});

export type Room = z.infer<typeof roomSchema>;
export type Report = z.infer<typeof reportSchema>;
export type Comparison = {
  id: string;
  propertyId?: string;
  savedAt?: number;
  property: string;
  room: Room;
  report: Report;
  photos: [File, File] | null;
  feedback?: "有帮助" | "不准确";
  marks: Record<number, "已确认" | "已忽略">;
  addition: string;
};

export const demo: Comparison = {
  id: "sample",
  property: "示例房源",
  room: "卧室",
  report: {
    status: "differences",
    summary: "两张示例图中的窗户与床的位置相符。靠右侧墙面的家具配置存在一处可见差异。",
    retake: null,
    findings: [{
      kind: "difference",
      category: "家具配置",
      observation: "宣传照中右侧靠墙有一张书桌，实拍照中同一位置为空。",
      listingEvidence: "画面右侧、靠近窗户的墙边可见木质书桌。",
      siteEvidence: "实拍照右侧同一段墙面与地板可见，画面中未见书桌。",
      confidence: "high",
      question: "书桌会随房交付吗？能否把随房家具写进交付清单？",
    }],
  },
  photos: null,
  marks: {},
  addition: "",
};
