"use client";

import { ArrowDown, ArrowUpRight, ClipboardList, FileSearch, Images } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import Header from "./header";
import { listContractRecords, listProperties, listRecords } from "../lib/records";
import { propertyPath, type Property } from "../lib/property";

const modules = [
  { href: "/match", icon: ClipboardList, title: "房源匹配", description: "确认预算和偏好，把手头的候选房源排出优先级。" },
  { href: "/compare", icon: Images, title: "实拍对比", description: "对照宣传照和现场照，记下看房时要核实的细节。" },
  { href: "/contract", icon: FileSearch, title: "合同审查", description: "核对合同原文，把签约前要问的问题整理出来。" },
];

import { sharePreview } from "../lib/share-preview";

export default function Home() {
  const [rows, setRows] = useState<Array<{ property: Property; photoCount: number; contractCount: number }> | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    Promise.all([listProperties(), listRecords(), listContractRecords()]).then(([properties, photos, contracts]) => {
      setRows(properties.sort((a, b) => b.updatedAt - a.updatedAt).map(property => ({
        property,
        photoCount: photos.filter(record => record.propertyId === property.id).length,
        contractCount: contracts.filter(record => record.propertyId === property.id).length,
      })));
    }).catch(() => setError(true));
  }, []);

  return <>
    <Header section="home" />
    <main className="frame">
      <section className="intro grid items-end md:grid-cols-[minmax(0,1fr)_auto]">
        <div><h1>租房<span>决策助手</span></h1><p>从筛选房源到实地看房、签约核对，把每一步的报告留在同一套房源下。</p></div>
        <a href="#recent" className="jump">最近的房源 <ArrowDown size={15} /></a>
      </section>
      {sharePreview && <section className="match-section flex flex-wrap items-center justify-between gap-4">
        <div><h2>体验青禾公寓</h2><p className="mt-2 max-w-[65ch] text-sm text-muted">从两套虚构房源开始，选中青禾公寓，再对比卧室照片、审查月租 4,900 元的合同。公开体验使用预置分析结果，档案只保存在你的浏览器。</p></div>
        <Link className="primary" href="/match/?sample=1">开始完整体验</Link>
      </section>}
      <nav className="home-tools" aria-label="选择租房工具">
        {modules.map(({ href, icon: Icon, title, description }) => <Link href={href} key={href} className="home-tool">
          <div className="flex items-center justify-between gap-3"><Icon size={24} strokeWidth={1.6} /><ArrowUpRight size={18} /></div>
          <h2>{title}</h2><p>{description}</p>
        </Link>)}
      </nav>
      <section id="recent" className="match-section recent-properties">
        <div className="flex flex-wrap items-center justify-between gap-3"><h2>最近的房源</h2><span className="text-xs text-muted">保存在此浏览器</span></div>
        {error ? <p className="alert" role="alert">本机房源档案暂时无法读取。</p> : rows === null ?
          <p className="mt-3 text-sm text-muted" role="status">正在读取房源档案…</p> : rows.length === 0 ?
          <p className="mt-3 text-sm text-muted">还没有房源档案。可从房源匹配里选定一套，或在保存报告时新建档案。</p> :
          <ul className="mt-4">{rows.map(({ property, photoCount, contractCount }) => <li key={property.id}>
            <Link className="property-row" href={propertyPath(property.id)}>
              <strong>{property.name}</strong>
              <span>匹配 {property.match ? 1 : 0} · 实拍 {photoCount} · 合同 {contractCount}</span>
              <ArrowUpRight size={17} />
            </Link>
          </li>)}</ul>}
      </section>
      <footer className="site-footer"><span>稳住 · 租房决策助手</span><span>本机房源档案</span></footer>
    </main>
  </>;
}
