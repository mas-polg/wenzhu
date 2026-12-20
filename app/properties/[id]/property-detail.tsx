"use client";

import { ArrowDown, ArrowLeft, ArrowRight, ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import Header from "../../header";
import MatchReasons from "../../match/reasons";
import { deletePropertyArchive, getProperty, listContractRecords, listRecords } from "../../../lib/records";
import { propertyModulePath, type Property } from "../../../lib/property";
import { matchStates } from "../../../lib/matching";
import type { Comparison } from "../../../lib/comparison";
import type { ContractRecord } from "../../../lib/contract";

type Archive = { property?: Property; photos: Comparison[]; contracts: ContractRecord[] };

const photoVerdicts = { consistent: "未见明显差异", differences: "存在可见差异", uncertain: "无法判断" };

export default function PropertyDetail({ id }: { id: string }) {
  const router = useRouter();
  const [archive, setArchive] = useState<Archive | null>(null);
  const [failed, setFailed] = useState(false);
  const [deleteState, setDeleteState] = useState<"confirm" | "deleting" | "failed" | null>(null);
  useEffect(() => {
    let canceled = false;
    Promise.all([getProperty(id), listRecords(), listContractRecords()]).then(([property, photos, contracts]) => {
      if (!canceled) setArchive({
        property,
        photos: photos.filter(record => record.propertyId === id).sort((a, b) => (b.savedAt ?? 0) - (a.savedAt ?? 0)),
        contracts: contracts.filter(record => record.propertyId === id).sort((a, b) => (b.savedAt ?? 0) - (a.savedAt ?? 0)),
      });
    }).catch(() => { if (!canceled) setFailed(true); });
    return () => { canceled = true; };
  }, [id]);

  const property = archive?.property;
  const match = property?.match;

  async function remove() {
    setDeleteState("deleting");
    try {
      await deletePropertyArchive(id);
      router.replace("/#recent");
    } catch {
      setDeleteState("failed");
    }
  }

  return <>
    <Header section="property" />
    <main className="frame">
      <section className="intro property-intro grid items-end md:grid-cols-[minmax(0,1fr)_auto]">
        <div>
          <Link className="plain mb-3 text-sm text-muted" href="/#recent"><ArrowLeft size={16} /> 房源档案</Link>
          <h1>{property?.name ?? "房源档案"}</h1>
          <p>{property ? "查看该房源的选房、看房和签约记录。" : failed ? "本机档案读取失败。" :
            archive ? "此浏览器中没有这套房源的档案。" : "正在读取本机档案…"}</p>
        </div>
        {property && <a className="jump" href="#property-reports">查看报告 <ArrowDown size={15} /></a>}
      </section>
      {archive && property && <>
        <div className="action-row property-actions">
          <Link className="primary" href={propertyModulePath("compare", id)}>开始看房对比 <ArrowRight size={17} /></Link>
          <Link className="match-secondary" href={propertyModulePath("contract", id)}>开始合同审查 <ArrowRight size={17} /></Link>
        </div>
        <section className="match-section" id="property-reports" aria-label="房源报告">
          <div className="property-report-grid">
            <section className="candidate-result" aria-labelledby="property-match">
              <h2 id="property-match">房源匹配</h2>
              {match ? <>
                <div className="property-report-meta">{matchStates[match.state]}
                  {match.state !== "excluded" && match.maximum > 0 && <span className="score-label">偏好 {match.score} / {match.maximum} 分</span>}
                </div>
                <p className="text-xs text-muted">可判断的条件 {match.known} / {match.checks.length} 项</p>
                <MatchReasons item={match} />
              </> : <p className="mt-3 text-sm text-muted">暂无匹配报告。</p>}
            </section>
            <div className="property-report-stack">
              <section className="candidate-result" aria-labelledby="property-photos">
                <h2 id="property-photos">实拍对比</h2>
                {archive.photos.length ? <ul className="mt-3">{archive.photos.map(record => <li key={record.id}>
                  <Link className="record-row" href={propertyModulePath("compare", id, record.id)}>
                    <span><strong>{record.room} · {photoVerdicts[record.report.status]}</strong><small className="property-report-summary">{record.report.summary}</small></span>
                    <ArrowUpRight className="shrink-0" size={17} />
                  </Link>
                </li>)}</ul> : <p className="mt-3 text-sm text-muted">保存实拍对比报告后会显示在这里。</p>}
              </section>
              <section className="candidate-result" aria-labelledby="property-contracts">
                <h2 id="property-contracts">合同审查</h2>
                {archive.contracts.length ? <ul className="mt-3">{archive.contracts.map(record => {
                  const priority = record.report.clauses.filter(clause => clause.level === "需重点确认");
                  return <li key={record.id}><Link className="record-row" href={propertyModulePath("contract", id, record.id)}>
                    <span><strong>{record.pages.length} 页 · {priority.length} 项需重点确认</strong><small className="property-report-summary">
                      {priority.length ? priority.map(clause => clause.topic).join("、") : `已核对 ${record.report.clauses.length} 项条款`}
                    </small></span><ArrowUpRight className="shrink-0" size={17} />
                  </Link></li>;
                })}</ul> : <p className="mt-3 text-sm text-muted">保存合同审查报告后会显示在这里。</p>}
              </section>
            </div>
          </div>
        </section>
        <div className="action-row pb-3">
          {deleteState ? <>
            <p className="text-sm text-muted">{deleteState === "failed" ? "删除失败，请重试。" : "删除此档案及其中保存的报告、照片和合同文字？"}</p>
            <button className="match-secondary" type="button" disabled={deleteState === "deleting"} onClick={() => void remove()}>确认删除</button>
            <button className="plain text-sm" type="button" disabled={deleteState === "deleting"} onClick={() => setDeleteState(null)}>取消</button>
          </> : <button className="plain text-xs text-muted" type="button" onClick={() => setDeleteState("confirm")}>删除房源档案</button>}
        </div>
      </>}
      <footer className="site-footer"><span>稳住 · 租房决策助手</span><span>档案和报告保存在此浏览器</span></footer>
    </main>
  </>;
}
