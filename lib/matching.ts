import { z } from "zod";

export const matchFields = ["rent", "area", "lease", "commute", "layout", "light", "furnishing"] as const;
export type MatchField = typeof matchFields[number];

export const layouts = ["开间", "一室", "一室一厅", "两室", "两室一厅", "两室两厅", "三室", "三室一厅", "三室两厅", "四室及以上"];
export const lightOptions = ["好", "一般", "弱"];
export const furnishingOptions = ["齐全", "部分", "无"];
export const fieldDetails: Record<MatchField, { label: string; unit?: string; options?: string[] }> = {
  rent: { label: "月租", unit: "元/月" },
  area: { label: "区域" },
  lease: { label: "可租时长", unit: "个月" },
  commute: { label: "单程通勤", unit: "分钟" },
  layout: { label: "户型", options: layouts },
  light: { label: "采光", options: lightOptions },
  furnishing: { label: "家具", options: furnishingOptions },
};
export const operators = { lte: "不超过", gte: "至少", eq: "为" } as const;
export const emptyValues: ListingValues = { rent: "", area: "", lease: "", commute: "", layout: "", light: "", furnishing: "" };

const interpretedRule = z.object({
  field: z.enum(matchFields),
  kind: z.enum(["required", "preferred"]),
  operator: z.enum(["eq", "lte", "gte"]),
  value: z.string(),
});
export const requirementSchema = z.object({ conditions: z.array(interpretedRule), unmapped: z.array(z.string()) });
export const listingSchema = z.object({
  rent: z.string(),
  area: z.string(),
  lease: z.string(),
  layout: z.string(),
  light: z.string(),
  furnishing: z.string(),
});

export type Requirements = z.infer<typeof requirementSchema>;
export type Rule = z.infer<typeof interpretedRule> & { id: string; weight: number };
export type ListingValues = Record<MatchField, string>;
export type Candidate = { id: string; name: string; values: ListingValues; confirmed: boolean };
export type MatchWorkspace = {
  id: "current";
  request: string;
  rules: Rule[];
  confirmed: boolean;
  unmapped: string[];
  candidates: Candidate[];
};

export const sampleRequest = "预算每月不超过 5000 元，必须是两室一厅，在西湖区，至少能租 12 个月。希望单程通勤不超过 30 分钟、采光好，最好家具齐全。";

export function sampleCandidates(): Candidate[] {
  return [
    { id: crypto.randomUUID(), name: "云栖里", confirmed: true,
      values: { rent: "4600", area: "西湖区", lease: "12", commute: "35", layout: "两室一厅", light: "一般", furnishing: "齐全" } },
    { id: crypto.randomUUID(), name: "青禾公寓", confirmed: true,
      values: { rent: "4900", area: "西湖区", lease: "12", commute: "24", layout: "两室一厅", light: "好", furnishing: "" } },
  ];
}

export function isKnownValue(field: MatchField, value: string) {
  const text = value.trim();
  if (!text) return false;
  const { unit, options } = fieldDetails[field];
  if (unit) return /^\d+(?:\.\d+)?$/.test(text) && Number.isFinite(Number(text)) && Number(text) > 0;
  return options ? options.includes(text) : text.length <= 100;
}

export function displayValue(field: MatchField, value: string) {
  const unit = fieldDetails[field].unit;
  return unit ? `${value} ${unit}` : value;
}

function normalize(text: string) {
  return text.normalize("NFKC").replace(/\s/g, "").toLowerCase();
}

function compareField(rule: Rule, actual: string): "met" | "unmet" | "unknown" {
  if (!isKnownValue(rule.field, actual)) return "unknown";
  const wanted = rule.value.trim();
  if (fieldDetails[rule.field].unit) {
    const left = Number(actual);
    const right = Number(wanted);
    if (rule.operator === "lte") return left <= right ? "met" : "unmet";
    if (rule.operator === "gte") return left >= right ? "met" : "unmet";
    return left === right ? "met" : "unmet";
  }
  if (rule.field === "area") {
    return normalize(wanted).split(/[、,／/或]/).some(area => area === normalize(actual)) ? "met" : "unmet";
  }
  if (rule.field === "layout" && /^[一两三]室$/.test(wanted)) {
    return actual.startsWith(wanted) ? "met" : "unmet";
  }
  if (rule.field === "layout" && /^[一两三]室$/.test(actual) && wanted.startsWith(actual) && actual !== wanted) {
    return "unknown";
  }
  return actual === wanted ? "met" : "unmet";
}

export const matchStates = { eligible: "符合硬性条件", verify: "需核实", excluded: "不符合硬性条件" } as const;
export const conditionStates = { met: "已满足", unmet: "不满足", unknown: "未知" } as const;

export function rankCandidates(rules: Rule[], candidates: Candidate[]) {
  const maximum = rules.reduce((total, rule) => total + (rule.kind === "preferred" ? rule.weight : 0), 0);
  return candidates.filter(candidate => candidate.confirmed).map(candidate => {
    const checks = rules.map(rule => ({
      rule, actual: candidate.values[rule.field], result: compareField(rule, candidate.values[rule.field]),
    }));
    const hardChecks = checks.filter(check => check.rule.kind === "required");
    const state = hardChecks.some(check => check.result === "unmet") ? "excluded" as const :
      hardChecks.some(check => check.result === "unknown") ? "verify" as const : "eligible" as const;
    const score = checks.reduce((total, check) => total + (check.rule.kind === "preferred" && check.result === "met" ? check.rule.weight : 0), 0);
    return { candidate, checks, state, score, maximum, known: checks.filter(check => check.result !== "unknown").length };
  }).sort((first, second) => {
    const order = { eligible: 0, verify: 1, excluded: 2 };
    return order[first.state] - order[second.state] || (first.state === "excluded" ? 0 : second.score - first.score);
  });
}
