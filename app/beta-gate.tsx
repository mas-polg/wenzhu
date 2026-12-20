"use client";

import { useEffect, useState, type ReactNode } from "react";
import { betaPreview } from "../lib/share-preview";

export default function BetaGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<"loading" | "ready" | "invite" | "failed">("loading");
  const [invalid, setInvalid] = useState(false);

  useEffect(() => {
    if (!betaPreview) return;
    setInvalid(new URLSearchParams(window.location.search).get("invite") === "invalid");
    fetch("/__beta/session", { cache: "no-store" })
      .then(async response => {
        if (!response.ok) throw new Error();
        const result = await response.json();
        setState(result.active ? "ready" : "invite");
      }).catch(() => setState("failed"));
  }, []);

  if (!betaPreview || state === "ready") return children;
  return <main className="frame">
    <section className="intro">
      <h1>稳住<span>邀请码内测</span></h1>
      <p>用自己的租房需求、照片和合同做真实分析，将报告保存到同一个房源档案。</p>
    </section>
    <section className="match-section">
      {state === "loading" && <p role="status">正在检查内测权限…</p>}
      {state === "failed" && <p className="alert" role="alert">内测服务暂时无法连接，请刷新重试。</p>}
      {state === "invite" && <form method="post" action="/__beta/login" className="max-w-[420px]">
        <label htmlFor="beta-invite" className="field-label">邀请码</label>
        <input className="field" id="beta-invite" name="invite" type="password" required maxLength={80} autoComplete="off" />
        {invalid && <p className="alert" role="alert">邀请码无效，请核对后重试。</p>}
        <button className="primary mt-4" type="submit">进入内测</button>
        <p className="mt-4 text-sm text-muted">分析资料会发送给 DeepSeek。保存的报告和原件留在当前浏览器。请在提交前遮挡姓名、证件号等个人信息。</p>
      </form>}
    </section>
  </main>;
}
