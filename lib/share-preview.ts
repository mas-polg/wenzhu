import type { Requirements } from "./matching";

export const betaPreview = process.env.NEXT_PUBLIC_INVITE_BETA === "1";

export const sharePreview = process.env.NEXT_PUBLIC_SAMPLE_ONLY === "1";

export const sampleRequirements: Requirements = {
  conditions: [
    { field: "rent", kind: "required", operator: "lte", value: "5000" },
    { field: "layout", kind: "required", operator: "eq", value: "两室一厅" },
    { field: "area", kind: "required", operator: "eq", value: "西湖区" },
    { field: "lease", kind: "required", operator: "gte", value: "12" },
    { field: "commute", kind: "preferred", operator: "lte", value: "30" },
    { field: "light", kind: "preferred", operator: "eq", value: "好" },
    { field: "furnishing", kind: "preferred", operator: "eq", value: "齐全" },
  ],
  unmapped: [],
};
