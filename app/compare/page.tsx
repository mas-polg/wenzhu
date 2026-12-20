"use client";

import { ArrowDown, ArrowRight, ArrowUpRight, Camera, Check, ChevronDown, ImagePlus, Images, Plus, ScanLine, ShieldCheck, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { demo, imageTypes, maxImageBytes, rooms, type Comparison, type Room } from "../../lib/comparison";
import { deleteRecord, getMatchWorkspace, getRecord, listRecords, saveRecord } from "../../lib/records";
import Header from "../header";
import Link from "next/link";
import { SharedPropertyPicker, usePropertyContext } from "../property-context";
import { propertyPath } from "../../lib/property";

import { betaPreview, sharePreview } from "../../lib/share-preview";

const photoLabels = ["宣传照片", "现场照片"];
const statuses = { consistent: "未见明显差异", differences: "存在可见差异", uncertain: "无法判断" };
const confidence = { high: "高", medium: "中", low: "低" };

function usePreview(file: File | null) {
  const [preview, setPreview] = useState("");
  useEffect(() => {
    const url = file ? URL.createObjectURL(file) : "";
    setPreview(url);
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [file]);
  return preview;
}

function Upload({ index, file, disabled, onFile }: {
  index: number; file: File | null; disabled: boolean; onFile: (file: File | null) => void;
}) {
  const preview = usePreview(file);
  const Icon = index === 0 ? ImagePlus : Camera;
  return <div className="min-w-0">
    <div className="mb-2 flex items-center justify-between gap-2">
      <span className="field-label">{photoLabels[index]}</span>
      {file && <button type="button" className="plain" disabled={disabled} aria-label={`移除${photoLabels[index]}`} onClick={() => onFile(null)}><X size={16} /></button>}
    </div>
    <label className={`upload relative flex flex-col items-center justify-center overflow-hidden ${disabled ? "locked" : ""}`}
      onDragOver={event => event.preventDefault()} onDrop={event => {
        event.preventDefault();
        if (!disabled && event.dataTransfer.files[0]) onFile(event.dataTransfer.files[0]);
      }}>
      <input type="file" aria-label={photoLabels[index]} disabled={disabled} accept={imageTypes.join(",")}
        className="sr-only" onChange={event => {
          if (event.currentTarget.files?.[0]) onFile(event.currentTarget.files[0]);
          event.currentTarget.value = "";
        }} />
      {preview ? <>
        {/* Local object URLs cannot be optimized by Next.js. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={preview} alt={photoLabels[index]} className="absolute inset-0 h-full w-full object-contain" />
        <span className="replace absolute bottom-2 right-2">更换</span>
      </> : <>
        <span className="upload-icon"><Icon size={23} strokeWidth={1.6} /></span>
        <span className="mt-3 text-sm font-semibold">{sharePreview ? "从拍摄建议下方载入示例照片" : "点击或拖拽上传"}</span>
        <span className="mt-1 text-xs text-muted">JPG / PNG / WebP · ≤ 10 MB</span>
      </>}
    </label>
  </div>;
}

function Originals({ record }: { record: Comparison }) {
  const listing = usePreview(record.photos?.[0] ?? null);
  const site = usePreview(record.photos?.[1] ?? null);
  return <div className="grid grid-cols-2 gap-3">
    {[listing, site].map((url, index) => <figure key={index}>
      {record.photos ?
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url || undefined} alt={photoLabels[index]} className="report-photo" /> :
        <div role="img" aria-label={`示例${photoLabels[index]}`} className={`sample-shot ${index === 1 ? "right" : ""}`} />}
      <figcaption className="mt-2 text-xs text-muted">{photoLabels[index]}</figcaption>
    </figure>)}
  </div>;
}

export default function Home() {
  const [property, setProperty] = useState("");
  const [properties, setProperties] = useState<string[]>([]);
  const [matchProperties, setMatchProperties] = useState<string[]>([]);
  const [room, setRoom] = useState<Room>("卧室");
  const [notes, setNotes] = useState("");
  const [photos, setPhotos] = useState<[File | null, File | null]>([null, null]);
  const [records, setRecords] = useState<Comparison[]>([]);
  const [active, setActive] = useState<Comparison | null>(null);
  const [history, setHistory] = useState(false);
  const [busy, setBusy] = useState<"upload" | "analysis" | "fixture" | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const reportRef = useRef<HTMLElement>(null);
  const historyRef = useRef<HTMLElement>(null);
  const linked = usePropertyContext();
  const linkedName = linked.property?.name ?? property;

  useEffect(() => {
    listRecords().then(setRecords).catch(() => setNotice("此浏览器暂时无法读取本机记录。"));
    getMatchWorkspace().then(workspace => setMatchProperties(workspace?.candidates.filter(item => item.confirmed).map(item => item.name) ?? [])).catch(() => {});
  }, []);

  useEffect(() => {
    if (!linked.reportId) return;
    let canceled = false;
    getRecord(linked.reportId).then(record => {
      if (!canceled && record?.propertyId === linked.requestedId) {
        setActive(record);
        setRoom(record.room);
      }
    }).catch(() => setNotice("无法打开这份本机报告。"));
    return () => { canceled = true; };
  }, [linked.reportId, linked.requestedId]);

  useEffect(() => {
    if (active) reportRef.current?.focus();
  }, [active?.id]);

  useEffect(() => {
    if (history) historyRef.current?.focus();
  }, [history]);

  function choosePhoto(index: number, file: File | null) {
    if (file && (!imageTypes.includes(file.type) || !file.size || file.size > maxImageBytes)) {
      setError(`${photoLabels[index]}须为 10 MB 以内的 JPG、PNG 或 WebP。`);
      return;
    }
    setPhotos(index === 0 ? [file, photos[1]] : [photos[0], file]);
    setError("");
  }

  function rememberProperty() {
    const name = property.trim();
    if (name && !properties.includes(name)) setProperties([...properties, name]);
  }

  async function useSamplePhotos() {
    setBusy("fixture");
    setError("");
    try {
      const response = await fetch("/sample-room.jpg");
      if (!response.ok) throw new Error();
      const image = await createImageBitmap(await response.blob());
      try {
        const width = Math.floor(image.width / 2);
        async function extract(index: number) {
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = image.height;
          const context = canvas.getContext("2d");
          if (!context) throw new Error();
          context.drawImage(image, index * width, 0, width, image.height, 0, 0, width, image.height);
          const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/jpeg", 0.9));
          if (!blob) throw new Error();
          return new File([blob], `示例${photoLabels[index]}.jpg`, { type: "image/jpeg" });
        }
        setPhotos(await Promise.all([extract(0), extract(1)]));
        setRoom("卧室");
        setNotice("已载入两张示例照片，可以开始 AI 对比。");
      } finally {
        image.close();
      }
    } catch {
      setError("示例照片暂时无法读取，请重试。");
    } finally {
      setBusy(null);
    }
  }

  async function compare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const [listing, site] = photos;
    if (!listing || !site) {
      setError("请先上传宣传照片和现场照片。");
      return;
    }
    rememberProperty();
    setError("");
    setNotice("");
    setBusy("upload");
    let stage: "upload" | "analysis" = "upload";
    try {
      const form = new FormData();
      form.append("room", room);
      form.append("notes", notes.trim());
      if (betaPreview) {
        const { prepareBrowserImage } = await import("../../lib/browser-materials");
        const [first, second] = await Promise.all([prepareBrowserImage(listing, 1600), prepareBrowserImage(site, 1600)]);
        form.append("listing", first);
        form.append("site", second);
      } else {
        form.append("listing", listing);
        form.append("site", site);
      }

      // XHR exposes actual upload completion, so analysis starts after the photos reach the server.
      const result = sharePreview ? demo.report : await new Promise<Comparison["report"]>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("POST", "/api/compare");
        xhr.responseType = "json";
        xhr.timeout = 65_000;
        xhr.upload.onload = () => {
          stage = "analysis";
          setBusy(stage);
        };
        xhr.onload = () => {
          if (xhr.status === 200 && xhr.response) resolve(xhr.response);
          else reject(new Error(xhr.response?.error || "分析未完成，请重试。"));
        };
        xhr.onerror = () => reject(new Error(stage === "upload" ? "上传失败，请检查网络后重试。" : "连接中断，请重新分析。"));
        xhr.ontimeout = () => reject(new Error("处理超时，请重试。"));
        xhr.send(form);
      });
      setActive({ id: crypto.randomUUID(), propertyId: linked.property?.id, property: linkedName.trim() || "未命名房源", room, report: result,
        photos: [listing, site], marks: {}, addition: "" });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "分析未完成，请重试。");
    } finally {
      setBusy(null);
    }
  }

  async function persist(record: Comparison) {
    setSaving(true);
    try {
      const saved = await saveRecord(record);
      setRecords(previous => [saved, ...previous.filter(item => item.id !== record.id)]);
      setActive(saved);
      if (saved.propertyId) linked.rememberLinkedProperty(saved.propertyId, saved.property);
      setNotice("报告已保存在此浏览器。");
    } catch {
      setNotice("保存失败。请检查此浏览器的存储空间或隐私设置。");
    } finally {
      setSaving(false);
    }
  }

  async function removeRecord(id: string) {
    try {
      await deleteRecord(id);
      setRecords(previous => previous.filter(item => item.id !== id));
      if (active?.id === id) setActive(null);
      setNotice("本机报告和照片已删除。");
    } catch {
      setNotice("删除失败，请重试。");
    }
  }

  const candidates = Array.from(new Set([...properties, ...matchProperties, ...records.map(item => item.property)]));
  const realReport = active && active.id !== "sample";

  return <>
    <Header section="photos" history={history} toggleHistory={() => setHistory(!history)} />

    <main className="frame">
      <section className="intro grid items-end md:grid-cols-[minmax(0,1fr)_auto]">
        <div>
          <h1>房源<span>实拍对比</span></h1>
          <p>并排查看宣传照和现场照，找出看房时值得核实的细节。</p>
        </div>
        <a href="#compare-form" className="jump"><ScanLine size={18} /> 开始对比 <ArrowDown size={15} /></a>
      </section>

      {history && <section ref={historyRef} tabIndex={-1} className="history-panel">
        <div className="flex justify-between gap-3"><h2>本机记录</h2><button className="plain" aria-label="关闭本机记录" onClick={() => setHistory(false)}><X size={19} /></button></div>
        {records.length === 0 ? <p className="mt-3 text-sm text-muted">还没有保存的对比报告。</p> :
          <ul className="mt-2">{records.map(record => <li key={record.id} className="record-row">
            <button className="plain text-left" onClick={() => { setActive(record); setHistory(false); }}>{record.property} · {record.room} <ArrowUpRight size={14} /></button>
            <button className="plain text-muted" onClick={() => void removeRecord(record.id)}>删除</button>
          </li>)}</ul>}
      </section>}

      <div className="workspace grid lg:grid-cols-[minmax(0,2.45fr)_minmax(254px,1fr)]">
        <form id="compare-form" onSubmit={compare} className="editor min-w-0">
          <div className="panel-heading flex items-center gap-3"><Images size={21} strokeWidth={1.65} /><h2>新建对比</h2></div>
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
            <div>
              <label className="field-label" htmlFor="property">候选房源</label>
              <div className="relative">
                <input className="field pr-10" id="property" autoComplete="off" list="properties" maxLength={60}
                  placeholder="选择已有房源，或输入新名称" value={linkedName} disabled={!!busy || !!linked.property} onChange={e => setProperty(e.target.value)} />
                <datalist id="properties">{candidates.map(name => <option key={name} value={name} />)}</datalist>
                <button type="button" className="field-add" title="添加候选房源" aria-label="添加候选房源"
                  disabled={!property.trim() || candidates.includes(property.trim()) || !!busy || !!linked.property}
                  onClick={() => { rememberProperty(); setNotice("候选房源已添加。"); }}><Plus size={17} /></button>
              </div>
              <SharedPropertyPicker properties={linked.properties} property={linked.property} disabled={!!busy}
                select={linked.setSelectedId} missing={linked.loaded && !!linked.requestedId && !linked.properties.some(item => item.id === linked.requestedId)} />
            </div>
            <div>
              <label className="field-label" htmlFor="room">房间类型</label>
              <div className="relative">
                <select className="field appearance-none pr-9" id="room" disabled={!!busy} value={room} onChange={e => setRoom(e.target.value as Room)}>
                  {rooms.map(option => <option key={option}>{option}</option>)}
                </select>
                <ChevronDown size={16} className="pointer-events-none absolute bottom-[13px] right-3 text-muted" />
              </div>
            </div>
          </div>
          <div className="mt-5 grid grid-cols-1 gap-4 min-[440px]:grid-cols-2">
            {photos.map((file, index) => <Upload key={index} index={index} file={file} disabled={!!busy || sharePreview} onFile={photo => choosePhoto(index, photo)} />)}
          </div>
          <label className="field-label mt-5 block" htmlFor="notes">备注 <span className="font-normal text-muted">（选填）</span></label>
          <textarea className="field min-h-[63px] resize-y" id="notes" maxLength={300} disabled={!!busy}
            value={notes} placeholder="例如，想重点确认靠窗的书桌是否保留" onChange={e => setNotes(e.target.value)} />
          <div className="action-row">
            <button type="submit" className="primary" disabled={!!busy}>
              {busy === "upload" ? "正在上传照片…" : busy === "analysis" ? "正在分析照片…" : sharePreview ? "查看示例对比结果" : "开始 AI 对比"}<ArrowRight size={18} />
            </button>
            <span className="text-xs text-muted" aria-live="polite">{photos.filter(Boolean).length} / 2 张照片已选择</span>
          </div>
          {error && <p className="alert" role="alert">{error}</p>}
        </form>

        <aside className="sidebar">
          <section aria-labelledby="guide">
            <h2 id="guide">拍摄建议</h2>
            <ul className="tips">
              <li><Check size={17} /><div><strong>拍摄同一个房间</strong><p>尽量站在宣传照的拍摄位置。</p></div></li>
              <li><Check size={17} /><div><strong>保留参照物</strong><p>让窗、门和大件家具入镜，方便定位。</p></div></li>
              <li><ShieldCheck size={17} /><div><strong>上传前遮挡个人信息</strong><p>{sharePreview ? "公开体验仅使用示例照片，保存的报告与照片留在此浏览器。" : "照片会发送给 AI 服务进行对比。保存的报告与照片仅留在此浏览器，可删除。"}</p></div></li>
            </ul>
          </section>
          <button type="button" className="sample-card" disabled={!!busy} onClick={() => void useSamplePhotos()}>
            <span className="sample-thumb" aria-hidden="true" />
            <span className="sample-caption"><span><strong>{busy === "fixture" ? "正在载入示例…" : "载入两张示例照片"}</strong><small>用同一间卧室的照片做真实对比</small></span><ArrowUpRight size={18} /></span>
          </button>
          {!sharePreview && <button type="button" className="sample-card" disabled={!!busy} onClick={() => { setActive({ ...demo }); reportRef.current?.focus(); }}>
            <span className="sample-caption"><span><strong>查看示例报告</strong><small>同一间卧室的两张照片</small></span><ArrowUpRight size={18} /></span>
          </button>}
        </aside>
      </div>

      {notice && <p className="mt-4 text-sm text-muted" role="status">{notice}</p>}

      {active && <section className="report" ref={reportRef} tabIndex={-1} aria-labelledby="report-title">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><p className="mb-2 text-sm text-muted">{active.property} · {active.room}</p><h2 id="report-title">对比报告</h2></div>
          <span className="status-tag">{statuses[active.report.status]}</span>
        </div>
        <p className="my-4 leading-relaxed">{active.report.summary}</p>
        {active.report.retake && <p className="alert mb-4">{active.report.retake}</p>}
        <Originals record={active} />
        {(["difference", "uncertain"] as const).map(kind => {
          const findings = active.report.findings.map((finding, index) => ({ finding, index })).filter(item => item.finding.kind === kind);
          if (!findings.length) return null;
          return <div className="report-group" key={kind}>
            <h3>{kind === "difference" ? "可观察差异" : "待核实事项"}</h3>
            {findings.map(({ finding, index }) => <article className="finding" key={index}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4>{finding.category}</h4>
                <span className="text-xs text-muted">置信度 · {confidence[finding.confidence]}</span>
              </div>
              <p className="my-2">{finding.observation}</p>
              <dl className="evidence grid gap-3 sm:grid-cols-2">
                <div><dt>宣传照依据</dt><dd>{finding.listingEvidence}</dd></div>
                <div><dt>现场照依据</dt><dd>{finding.siteEvidence}</dd></div>
              </dl>
              <p className="mt-3"><strong>建议核实</strong>　{finding.question}</p>
              <div className="feedback mt-3">
                {(["已确认", "已忽略"] as const).map(mark => <button key={mark} type="button"
                  aria-pressed={active.marks[index] === mark} onClick={() => {
                    const marks = { ...active.marks };
                    if (marks[index] === mark) delete marks[index];
                    else marks[index] = mark;
                    setActive({ ...active, marks });
                  }}>{mark}</button>)}
              </div>
            </article>)}
          </div>;
        })}
        <label className="field-label mt-6 block" htmlFor="addition">补充现场发现</label>
        <textarea id="addition" className="field min-h-[66px]" maxLength={500} value={active.addition}
          onChange={event => setActive({ ...active, addition: event.target.value })} />
        <div className="feedback action-row">
          {(["有帮助", "不准确"] as const).map(value => <button type="button" key={value} aria-pressed={active.feedback === value}
            onClick={() => setActive({ ...active, feedback: active.feedback === value ? undefined : value })}>{value}</button>)}
          {realReport && <button type="button" className="primary" disabled={saving} onClick={() => void persist(active)}>
            {saving ? "正在保存…" : "保存到本机"}<ArrowRight size={16} />
          </button>}
          {active.savedAt && active.propertyId && <Link className="match-secondary" href={propertyPath(active.propertyId)}>查看房源档案 <ArrowUpRight size={15} /></Link>}
        </div>
      </section>}
      <footer className="site-footer"><span>稳住 · 租房决策助手</span><span>照片对比仅依据可见内容</span></footer>
    </main>
  </>;
}
