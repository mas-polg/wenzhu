import { extractRequirements } from "../../../../lib/analysis/requirements";

export function POST(request: Request) {
  return extractRequirements(request);
}
