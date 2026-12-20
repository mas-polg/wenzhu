import type { Metadata } from "next";
import { Suspense } from "react";

export const metadata: Metadata = {
  title: "合同审查 · 稳住",
  description: "核对租房合同原文，整理签约前需要确认的问题。",
};

export default function ContractLayout({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={null}>{children}</Suspense>;
}
