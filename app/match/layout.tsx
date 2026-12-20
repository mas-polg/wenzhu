import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "房源匹配 · 稳住",
  description: "确认租房条件，对已收集的候选房源进行筛选和偏好排序。",
};

export default function MatchLayout({ children }: { children: React.ReactNode }) {
  return children;
}
