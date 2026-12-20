"use client";

import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ArrowUpRight, FileSearch, FileUp, ShieldCheck, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import Header from "../header";
import { contractFileTypes, maxContractBytes, maxContractPages, maxPageText, pageCountWarning, type ContractPage, type ContractRecord, type ContractReport } from "../../lib/contract";
import { deleteContractRecord, getContractRecord, getMatchWorkspace, listContractRecords, listRecords, saveContractRecord } from "../../lib/records";
import { SharedPropertyPicker, usePropertyContext } from "../property-context";
import { propertyPath } from "../../lib/property";

import { betaPreview, sharePreview } from "../../lib/share-preview";

const fixturePath = "/sample-lease.pdf";

async function request<T>(endpoint: string, body: BodyInit, headers?: HeadersInit): Promise<T> {
  const response = await fetch(endpoint, { method: "POST", body, headers });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "处理未完成，请重试。");
  return result;
}

export default function ContractPage() {
  const [property, setProperty] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [urls, setUrls] = useState<string[]>([]);
  const [filenames, setFilenames] = useState<string[]>([]);
  const [pages, setPages] = useState<ContractPage[]>([]);
  const [pageIndex, setPageIndex] = useState(0);
  const [confirmed, setConfirmed] = useState(false);
  const [incomplete, setIncomplete] = useState(false);
  const [report, setReport] = useState<ContractRecord | null>(null);
  const [records, setRecords] = useState<ContractRecord[]>([]);
  const [photoProperties, setPhotoProperties] = useState<string[]>([]);
  const [history, setHistory] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const textRef = useRef<HTMLElement>(null);
  const reportRef = useRef<HTMLElement>(null);
  const historyRef = useRef<HTMLElement>(null);
  const linked = usePropertyContext();
  const linkedName = linked.property?.name ?? property;
  const selectProperty = linked.setSelectedId;
  const pageWarning = pageCountWarning(pages);
  const hasUncertainPages = Boolean(pageWarning || pages.some(page => page.warning || !page.text.trim()));
  const page = pages[pageIndex];
  const candidates = Array.from(new Set([...photoProperties, ...records.map(record => record.property)]));
  const sourceName = files[0]?.type === "application/pdf" ? 0 : pageIndex;

  useEffect(() => {
    Promise.all([listContractRecords(), listRecords(), getMatchWorkspace()]).then(([contracts, photos, matching]) => {
      setRecords(contracts);
      setPhotoProperties([...photos.map(record => record.property),
        ...(matching?.candidates.filter(item => item.confirmed).map(item => item.name) ?? [])]);
    }).catch(() => setNotice("此浏览器暂时无法读取本机记录。"));
  }, []);
  useEffect(() => {
    const previews = files.map(file => URL.createObjectURL(file));
    setUrls(previews);
    return () => previews.forEach(url => URL.revokeObjectURL(url));
  }, [files]);
  useEffect(() => {
    if (pages.length && !report) textRef.current?.focus();
  }, [pages.length, report?.id]);
  useEffect(() => { if (report) reportRef.current?.focus(); }, [report?.id]);
  useEffect(() => { if (history) historyRef.current?.focus(); }, [history]);

  function chooseFiles(next: File[]) {
    if (!next.length) return;
    if (next.length > maxContractPages || next.some(file => !contractFileTypes.includes(file.type) || !file.size) ||
        (next.length !== 1 && next.some(file => file.type === "application/pdf"))) {
      setError("请选择一份 PDF，或最多八张 JPG、PNG、WebP 照片。");
      return;
    }
    if (next.reduce((total, file) => total + file.size, 0) > maxContractBytes) {
      setError("合同文件合计不得超过 12 MB。");
      return;
    }
    setFiles(next);
    setFilenames(next.map(file => file.name));
    setPages([]);
    setPageIndex(0);
    setReport(null);
    setConfirmed(false);
    setIncomplete(false);
    setError("");
    setNotice("");
  }

  function moveFile(index: number, offset: number) {
    const next = [...files];
    const target = index + offset;
    [next[index], next[target]] = [next[target], next[index]];
    chooseFiles(next);
  }

  async function useFixture() {
    setError("");
    setBusy("fixture");
    try {
      const response = await fetch(fixturePath);
      if (!response.ok) throw new Error("示例合同暂不可用，请重试。");
      chooseFiles([new File([await response.blob()], "青禾公寓虚构住房租赁合同.pdf", { type: "application/pdf" })]);
      document.querySelector("#contract-upload")?.scrollIntoView();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "示例合同读取失败。");
    } finally {
      setBusy("");
    }
  }

  async function extract(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!files.length) {
      setError("请先选择合同 PDF 或照片。");
      return;
    }
    setBusy("extract");
    setError("");
    setNotice("");
    try {
      const body = new FormData();
      files.forEach(file => body.append("files", file));
      const result = sharePreview ? (await import("../../lib/share-contract.json")).default as { pages: ContractPage[] } :
        betaPreview ? await (await import("../../lib/browser-materials")).extractBrowserContract(files) :
        await request<{ pages: ContractPage[] }>("/api/contracts/extract", body);
      setPages(result.pages);
      setPageIndex(0);
      setReport(null);
      setConfirmed(false);
      setIncomplete(false);
      requestAnimationFrame(() => textRef.current?.focus());
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "上传或识别未完成，请重试。");
    } finally {
      setBusy("");
    }
  }

  async function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    setBusy("review");
    try {
      const result = sharePreview ? (await import("../../lib/share-contract.json")).default.report as ContractReport :
        await request<ContractReport>("/api/contracts/review",
        JSON.stringify({ pages, incomplete }), { "Content-Type": "application/json" });
      setReport({
        id: crypto.randomUUID(), propertyId: linked.property?.id, property: linkedName.trim() || "未命名房源",
        filenames, pages, incomplete, report: result, checked: [],
      });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "生成报告失败。");
    } finally {
      setBusy("");
    }
  }

  function updatePage(text: string) {
    setPages(pages.map((item, index) => index === pageIndex ? { ...item, text } : item));
    setConfirmed(false);
    setReport(null);
  }

  const openRecord = useCallback((record: ContractRecord) => {
    setFiles([]);
    setFilenames(record.filenames);
    setProperty(record.property);
    selectProperty(record.propertyId ?? "");
    setPages(record.pages);
    setPageIndex(0);
    setConfirmed(true);
    setIncomplete(record.incomplete);
    setReport(record);
    setError("");
    setNotice("");
    setHistory(false);
  }, [selectProperty]);

  useEffect(() => {
    if (!linked.reportId) return;
    let canceled = false;
    getContractRecord(linked.reportId).then(record => {
      if (!canceled && record?.propertyId === linked.requestedId) openRecord(record);
    }).catch(() => setNotice("无法打开这份本机报告。"));
    return () => { canceled = true; };
  }, [linked.reportId, linked.requestedId, openRecord]);

  async function save(record: ContractRecord) {
    setBusy("save");
    try {
      const saved = await saveContractRecord(record);
      setRecords(previous => [saved, ...previous.filter(item => item.id !== record.id)]);
      setReport(saved);
      if (saved.propertyId) linked.rememberLinkedProperty(saved.propertyId, saved.property);
      setNotice("合同报告已保存在此浏览器。");
    } catch {
      setNotice("保存失败，请检查本机存储空间。");
    } finally {
      setBusy("");
    }
  }

  async function remove(id: string) {
    setBusy("delete");
    try {
      await deleteContractRecord(id);
      setRecords(previous => previous.filter(record => record.id !== id));
      if (report?.id === id) {
        setReport(null);
        setPages([]);
        setFilenames([]);
        setFiles([]);
        setConfirmed(false);
        setIncomplete(false);
      }
      setNotice("本机合同报告和核对文字已删除。");
    } catch {
      setNotice("删除失败，请重试。");
    } finally {
      setBusy("");
    }
  }

  return <>
    <Header section="contract" history={history} toggleHistory={() => setHistory(!history)} />
    <main className="frame">
      <section className="intro grid items-end md:grid-cols-[minmax(0,1fr)_auto]">
        <div><h1>租房<span>合同审查</span></h1><p>对照合同原文，整理签约前要确认的条款和问题。</p></div>
        <a className="jump" href="#contract-upload"><FileSearch size={18} /> 上传合同 <ArrowDown size={15} /></a>
      </section>
      {history && <section ref={historyRef} tabIndex={-1} className="history-panel">
        <div className="flex justify-between gap-3"><h2>本机合同记录</h2><button className="plain" aria-label="关闭本机记录" onClick={() => setHistory(false)}><X size={19} /></button></div>
        {records.length ? <ul className="mt-2">{records.map(record => <li key={record.id} className="record-row">
          <button className="plain text-left" disabled={!!busy} onClick={() => openRecord(record)}>{record.property} <ArrowUpRight size={14} /></button>
          <button className="plain text-muted" disabled={!!busy} onClick={() => void remove(record.id)}>删除</button>
        </li>)}</ul> : <p className="mt-3 text-sm text-muted">还没有保存的合同报告。</p>}
      </section>}
      <div className="workspace grid lg:grid-cols-[minmax(0,2.45fr)_minmax(254px,1fr)]">
        <form id="contract-upload" onSubmit={extract} className="editor min-w-0">
          <div className="panel-heading flex items-center gap-3"><FileUp size={21} strokeWidth={1.65} /><h2>上传合同</h2></div>
          <label htmlFor="contract-property" className="field-label">候选房源</label>
          <input id="contract-property" list="contract-properties" className="field" placeholder="选择已有房源，或输入新名称"
            autoComplete="off" maxLength={60} value={linkedName} disabled={!!busy || !!linked.property} onChange={event => setProperty(event.target.value)} />
          <SharedPropertyPicker properties={linked.properties} property={linked.property} disabled={!!busy}
            select={selectProperty} missing={linked.loaded && !!linked.requestedId && !linked.properties.some(item => item.id === linked.requestedId)} />
          <datalist id="contract-properties">{candidates.map(name => <option key={name} value={name} />)}</datalist>
          <label className={`upload contract-drop mt-5 flex flex-col items-center justify-center ${busy ? "locked" : ""}`}
            onDragOver={event => event.preventDefault()} onDrop={event => {
              event.preventDefault();
              if (!busy && !sharePreview) chooseFiles(Array.from(event.dataTransfer.files));
            }}>
            <input className="sr-only" type="file" multiple accept={contractFileTypes.join(",")} aria-label="合同文件" disabled={!!busy || sharePreview}
              onChange={event => { chooseFiles(Array.from(event.currentTarget.files ?? [])); event.currentTarget.value = ""; }} />
            <span className="upload-icon"><FileUp size={23} strokeWidth={1.6} /></span>
            <span className="mt-3 text-sm font-semibold">{sharePreview ? "从右栏载入青禾公寓示例合同" : files.length ? "点击或拖拽更换合同" : "点击或拖拽上传合同"}</span>
            <span className="mt-1 text-xs text-muted">PDF 或 JPG / PNG / WebP · 最多 8 页 · 合计 ≤ 12 MB</span>
          </label>
          {files.length > 0 && <ol className="mt-2" aria-label="文件顺序">
            {files.map((file, index) => <li key={index} className="record-row">
              <a className="plain break-all" href={urls[index]} target="_blank" rel="noreferrer">{files.length > 1 ? `第 ${index + 1} 张 · ` : ""}{file.name}<ArrowUpRight size={14} className="shrink-0" /></a>
              {files.length > 1 && <span className="flex gap-3">
                <button className="plain disabled:opacity-30" type="button" disabled={!!busy || index === 0} aria-label={`上移第 ${index + 1} 张`} onClick={() => moveFile(index, -1)}><ArrowUp size={16} /></button>
                <button className="plain disabled:opacity-30" type="button" disabled={!!busy || index === files.length - 1} aria-label={`下移第 ${index + 1} 张`} onClick={() => moveFile(index, 1)}><ArrowDown size={16} /></button>
              </span>}
            </li>)}
          </ol>}
          <div className="action-row"><button className="primary" type="submit" disabled={!!busy}>{busy === "extract" ? "正在上传并识别…" : "识别合同文字"}<ArrowRight size={18} /></button></div>
          {!pages.length && error && <p className="alert" role="alert">{error}</p>}
        </form>
        <aside className="sidebar">
          <section>
            <h2>上传前</h2>
            <ul className="tips">
              <li><FileSearch size={17} /><div><strong>按页上传完整合同</strong><p>照片应清晰、完整。可先调整照片顺序，再识别文字。</p></div></li>
              <li><ShieldCheck size={17} /><div><strong>遮挡个人信息</strong><p>{sharePreview ? "公开体验使用预置识别和审查结果，保存的报告和核对文字留在此浏览器。" : "扫描页和照片会发给 DeepSeek 识别，审查时会发送你核对后的文字。保存的报告和核对文字留在此浏览器。"}</p></div></li>
            </ul>
          </section>
          <button className="sample-card contract-sample" type="button" disabled={!!busy} onClick={() => void useFixture()}>
            <span className="sample-caption"><span><strong>{busy === "fixture" ? "正在加载示例…" : "使用虚构合同"}</strong><small>青禾公寓 · 两页 PDF</small></span><ArrowUpRight size={18} /></span>
          </button>
        </aside>
      </div>
      {page && <section className="report contract-text" tabIndex={-1} ref={textRef} aria-labelledby="text-title">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="text-title">核对合同文字</h2>
          {urls[sourceName] && <a className="plain text-sm" href={urls[sourceName]} target="_blank" rel="noreferrer">打开原件 <ArrowUpRight size={15} /></a>}
        </div>
        <p className="mt-2 text-sm text-muted">{sharePreview ? "对照原件核对每页的金额、日期、条号和页序。" : "请核对每页的金额、日期、条号和页序。可直接修改识别文字。"}</p>
        {pageWarning && <p className="alert" role="status">{pageWarning}</p>}
        <div className="feedback action-row" aria-label="合同页码">
          {pages.map((item, index) => <button key={index} type="button" aria-pressed={pageIndex === index} onClick={() => setPageIndex(index)}>
            第 {index + 1} 页{item.warning || !item.text.trim() ? " · 待核对" : ""}
          </button>)}
        </div>
        {page.warning && <p className="alert" role="status">{page.warning}</p>}
        <form className="mt-4" onSubmit={review}>
          <label className="field-label" htmlFor="contract-page-text">第 {pageIndex + 1} 页原文 <span className="font-normal text-muted">· {page.source === "pdf" ? "PDF 文字" : page.source === "ocr" ? "图像识别" : "手动录入"}</span></label>
          <textarea className="field contract-transcript" id="contract-page-text" maxLength={maxPageText} value={page.text}
            disabled={!!busy} readOnly={sharePreview} onChange={event => updatePage(event.target.value)} />
          {hasUncertainPages && <label className="contract-check">
            <input type="checkbox" checked={incomplete} disabled={!!busy} onChange={event => { setIncomplete(event.target.checked); setReport(null); }} />
            仍可能缺页或看不清，仅按已核对的文字审查
          </label>}
          <label className="contract-check">
            <input type="checkbox" checked={confirmed} disabled={!!busy} onChange={event => setConfirmed(event.target.checked)} />
            我已对照原件核对所提供的文字
          </label>
          <div className="action-row">
            <button className="primary" type="submit" disabled={!!busy || !confirmed || !pages.some(item => item.text.trim()) ||
              (!incomplete && Boolean(pageWarning || pages.some(item => !item.text.trim())))}>
              {busy === "review" ? "正在审查条款…" : "生成风险报告"}<ArrowRight size={18} />
            </button>
          </div>
          {error && <p className="alert" role="alert">{error}</p>}
        </form>
      </section>}
      {report && <section className="report" tabIndex={-1} ref={reportRef} aria-labelledby="contract-report">
        <p className="mb-2 text-sm text-muted">{report.property} · {report.pages.length} 页</p>
        <h2 id="contract-report">合同风险报告</h2>
        <p className="my-3 text-sm text-muted">基于核对后的合同文字，供签约前逐项沟通。报告未查询地方规则或判断法律效力。</p>
        {report.incomplete && <p className="alert mb-4">当前报告只覆盖你确认的可读文字，缺页或模糊处仍需核对。</p>}
        <div className="contract-findings">
          {report.report.clauses.map(clause => <article className="finding contract-finding" key={clause.topic}>
            <div className="flex flex-wrap items-center justify-between gap-2"><h3>{clause.topic}</h3><span className="contract-level" data-level={clause.level}>{clause.level}</span></div>
            <p className="my-2">{clause.explanation}</p>
            {clause.evidence.map((evidence, index) => <blockquote key={index} className="evidence mt-2">
              <button className="plain mb-1 text-xs font-semibold" type="button" onClick={() => { setPageIndex(evidence.page - 1); textRef.current?.focus(); }}>第 {evidence.page} 页原文 <ArrowLeft size={13} /></button>
              <p className="whitespace-pre-wrap">{evidence.quote}</p>
            </blockquote>)}
            <p className="mt-3"><strong>关注原因</strong>　{clause.reason}</p>
            <p className="mt-1"><strong>建议提问</strong>　{clause.question}</p>
            <label className="contract-check">
              <input type="checkbox" disabled={!!busy} checked={report.checked.includes(clause.topic)} onChange={event => {
                const checked = event.target.checked ? [...report.checked, clause.topic] : report.checked.filter(item => item !== clause.topic);
                setReport({ ...report, checked });
              }} />
              已确认 {clause.topic}
            </label>
          </article>)}
        </div>
        <div className="action-row"><button type="button" className="primary" disabled={!!busy} onClick={() => void save(report)}>
          {busy === "save" ? "正在保存…" : "保存到本机"} <ArrowRight size={18} />
        </button>
        {report.savedAt && report.propertyId && <Link className="match-secondary" href={propertyPath(report.propertyId)}>查看房源档案 <ArrowUpRight size={15} /></Link>}
        </div>
      </section>}
      {notice && <p className="my-4 text-sm text-muted" role="status">{notice}</p>}
      <footer className="site-footer"><span>稳住 · 租房决策助手</span><span>以签约材料原文为准</span></footer>
    </main>
  </>;
}
