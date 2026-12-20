import { reviewContract } from "../../../../lib/analysis/review";

export function POST(request: Request) {
  return reviewContract(request);
}
