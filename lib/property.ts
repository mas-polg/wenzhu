import type { rankCandidates } from "./matching";
import { betaPreview, sharePreview } from "./share-preview";

export type MatchSnapshot = ReturnType<typeof rankCandidates>[number];

export type Property = {
  id: string;
  name: string;
  updatedAt: number;
  match?: MatchSnapshot;
};

export const propertyPath = (id: string) => (betaPreview || sharePreview) ? "/property/?id=" + encodeURIComponent(id) : "/properties/" + encodeURIComponent(id);

export function propertyModulePath(module: "compare" | "contract", propertyId: string, reportId?: string) {
  const query = new URLSearchParams({ property: propertyId });
  if (reportId) query.set("report", reportId);
  return "/" + module + "?" + query.toString();
}
