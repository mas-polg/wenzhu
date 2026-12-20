import Link from "next/link";
import { History, House } from "lucide-react";
import { betaPreview } from "../lib/share-preview";

export default function Header({ section, history, toggleHistory }: {
  section: "home" | "photos" | "contract" | "match" | "property";
  history?: boolean;
  toggleHistory?: () => void;
}) {
  return <header className="site-header">
    <div className="frame product-header">
      <Link className="brand flex items-center gap-3" href="/" aria-label="稳住首页">
        <span className="brand-mark"><House size={20} strokeWidth={2.1} /></span>
        <span>稳住<span className="brand-divider">/</span><small>租房决策助手</small></span>
      </Link>
      <nav className="product-nav" aria-label="租房工具">
        <Link href="/match" aria-current={section === "match" ? "page" : undefined}>房源匹配</Link>
        <Link href="/compare" aria-current={section === "photos" ? "page" : undefined}>实拍对比</Link>
        <Link href="/contract" aria-current={section === "contract" ? "page" : undefined}>合同审查</Link>
      </nav>
      <div className="header-actions">
      {toggleHistory && <button type="button" className="history-button" aria-expanded={history} onClick={toggleHistory}>
        <History size={16} /><span>本机记录</span>
      </button>}
      {betaPreview && <form method="post" action="/__beta/logout"><button type="submit" className="history-button">退出内测</button></form>}
      </div>
    </div>
  </header>;
}
