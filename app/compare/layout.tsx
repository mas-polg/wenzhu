import type { Metadata } from "next";
import { Suspense } from "react";

export const metadata: Metadata = {
  title: "实拍对比 · 稳住",
  description: "并排查看房源宣传照和现场实拍，带着核实清单去看房。",
};

export default function CompareLayout({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={null}>{children}</Suspense>;
}
