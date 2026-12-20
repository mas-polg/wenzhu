import type { Metadata } from "next";
import "./globals.css";
import BetaGate from "./beta-gate";

export const metadata: Metadata = {
  title: "稳住 · 租房决策助手",
  description: "比对候选房源、实拍照片与租房合同，把报告集中到同一房源档案。",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="zh-CN"><body><BetaGate>{children}</BetaGate></body></html>;
}
