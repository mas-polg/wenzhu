"use client";

import { ArrowDown, ArrowRight, ArrowUpRight, ClipboardList, ListFilter, Plus, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Header from "../header";
import MatchReasons from "./reasons";
import { propertyModulePath, propertyPath, type MatchSnapshot } from "../../lib/property";
import { CandidateEditor, RuleEditor } from "./editors";
import {
  emptyValues, isKnownValue, matchStates, rankCandidates, sampleCandidates, sampleRequest,
  type Candidate, type ListingValues, type MatchWorkspace, type Requirements, type Rule,
} from "../../lib/matching";
import { deleteMatchWorkspace, getMatchWorkspace, listContractRecords, listRecords, saveMatchedProperty, saveMatchWorkspace } from "../../lib/records";

import { betaPreview, sampleRequirements, sharePreview } from "../../lib/share-preview";

async function getResult<T>(endpoint: string, options: RequestInit): Promise<T> {
  const response = await fetch(endpoint, { method: "POST", ...options });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "处理未完成，请重试。");
  return result;
}

const startingWorkspace: MatchWorkspace = { id: "current", request: "", rules: [], confirmed: false, unmapped: [], candidates: [] };
const outcome = ["eligible", "verify", "excluded"] as const;

export default function MatchPage() {
  const router = useRouter();
  const [workspace, setWorkspace] = useState(startingWorkspace);
  const [saved, setSaved] = useState<MatchWorkspace>();
  const [propertyNames, setPropertyNames] = useState<string[]>([]);
  const [history, setHistory] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const conditionRef = useRef<HTMLElement>(null);
  const historyRef = useRef<HTMLElement>(null);
  const valid = workspace.rules.length > 0 && workspace.rules.every(rule => isKnownValue(rule.field, rule.value));
  const ranked = workspace.confirmed && valid ? rankCandidates(workspace.rules, workspace.candidates) : [];
  const pending = workspace.candidates.filter(item => !item.confirmed).length;

  useEffect(() => {
    Promise.all([getMatchWorkspace(), listRecords(), listContractRecords()]).then(([matching, photos, contracts]) => {
      setSaved(matching);
      setPropertyNames(Array.from(new Set([...photos, ...contracts].map(record => record.property))));
    }).catch(() => setNotice("此浏览器暂时无法读取本机记录。"));
  }, []);
  useEffect(() => { if (history) historyRef.current?.focus(); }, [history]);

  useEffect(() => {
    if (sharePreview && new URLSearchParams(window.location.search).get("sample") === "1") useSample();
  }, []);

  function replaceRules(rules: Rule[]) {
    setWorkspace(current => ({ ...current, rules }));
  }

  function updateCandidate(candidate: Candidate) {
    setWorkspace(current => ({ ...current, candidates: current.candidates.map(item => item.id === candidate.id ? candidate : item) }));
  }

  function useSample() {
    setWorkspace({ ...startingWorkspace, request: sampleRequest, candidates: sampleCandidates() });
    setNotice("已填入虚构需求和两套候选房源。提取并确认条件后即可查看排序。");
    setError("");
    document.getElementById("match-request")?.focus();
  }

  async function extractRequirements(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    setBusy("requirements");
    try {
      const result = sharePreview ? sampleRequirements : await getResult<Requirements>("/api/match/requirements", {
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ request: workspace.request }),
      });
      const rules = result.conditions.map(condition => ({
        ...condition, value: isKnownValue(condition.field, condition.value) ? condition.value : "",
        id: crypto.randomUUID(), weight: 2,
      }));
      setWorkspace(current => ({ ...current, rules, unmapped: result.unmapped, confirmed: false }));
      requestAnimationFrame(() => conditionRef.current?.focus());
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "需求提取失败。");
    } finally {
      setBusy("");
    }
  }

  async function importScreenshot(candidate: Candidate, file: File) {
    setError("");
    setNotice("");
    setBusy(candidate.id);
    try {
      const body = new FormData();
      if (betaPreview) {
        const { prepareBrowserImage } = await import("../../lib/browser-materials");
        body.append("screenshot", await prepareBrowserImage(file, 2800));
      } else {
        body.append("screenshot", file);
      }
      const extracted = await getResult<Partial<ListingValues>>("/api/match/listing", { body });
      const values = { ...extracted, ...Object.fromEntries(Object.entries(candidate.values).filter(([, value]) => value.trim())) };
      updateCandidate({ ...candidate, values: { ...emptyValues, ...values }, confirmed: false });
      setNotice(Object.values(extracted).some(Boolean)
        ? `${candidate.name || "候选房源"}的截图识别完成，已填写可读取的空白字段。请核对后确认。`
        : "截图里没有可读取的字段。请重新上传清晰截图，或手动录入。");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "截图识别失败。");
    } finally {
      setBusy("");
    }
  }

  async function persist(remove = false) {
    setBusy("save");
    try {
      if (remove) {
        await deleteMatchWorkspace();
        setSaved(undefined);
        setNotice("本机匹配记录已删除。");
      } else {
        await saveMatchWorkspace(workspace);
        setSaved(workspace);
        setNotice("需求、候选房源和匹配结果已保存在此浏览器。");
      }
    } catch {
      setNotice("本机记录更新失败，请重试。");
    } finally {
      setBusy("");
    }
  }

  async function selectProperty(match: MatchSnapshot, destination?: "compare" | "contract") {
    setBusy("property");
    setError("");
    try {
      await saveMatchedProperty(match);
      const { id } = match.candidate;
      router.push(destination ? propertyModulePath(destination, id) : propertyPath(id));
    } catch {
      setError("房源档案保存失败，请检查本机存储空间后重试。");
    } finally {
      setBusy("");
    }
  }

  return <>
    <Header section="match" history={history} toggleHistory={() => setHistory(!history)} />
    <main className="frame">
      <section className="intro grid items-end md:grid-cols-[minmax(0,1fr)_auto]">
        <div><h1>候选<span>房源匹配</span></h1><p>先确认租房条件，再比较手头房源，决定哪些值得约看。</p></div>
        <a className="jump" href="#match-request"><ListFilter size={18} /> 填写需求 <ArrowDown size={15} /></a>
      </section>
      {history && <section className="history-panel" tabIndex={-1} ref={historyRef}>
        <div className="flex items-center justify-between"><h2>本机匹配记录</h2><button className="plain" aria-label="关闭本机记录" onClick={() => setHistory(false)}><X size={19} /></button></div>
        {saved ? <div className="record-row mt-2">
          <button className="plain" disabled={!!busy} onClick={() => {
            setWorkspace(saved); setHistory(false); setError(""); setNotice("已打开保存的匹配记录。");
          }}>最近一次匹配 · {saved.candidates.filter(item => item.confirmed).length} 套房源 <ArrowUpRight size={15} /></button>
          <button type="button" className="plain text-muted" disabled={!!busy} onClick={() => void persist(true)}>删除</button>
        </div> : <p className="mt-3 text-sm text-muted">还没有保存的匹配记录。</p>}
      </section>}
      <div className="workspace grid lg:grid-cols-[minmax(0,2.45fr)_minmax(254px,1fr)]">
        <form className="editor min-w-0" onSubmit={extractRequirements}>
          <div className="panel-heading flex items-center gap-3"><ClipboardList size={21} strokeWidth={1.65} /><h2>填写租房需求</h2></div>
          <label className="sr-only" htmlFor="match-request">租房需求</label>
          <textarea id="match-request" className="field match-request" maxLength={1500} value={workspace.request} disabled={!!busy} readOnly={sharePreview}
            placeholder="例如，月租不超过 5000 元，必须是两室一厅。希望通勤 30 分钟以内，采光好。"
            onChange={event => setWorkspace(current => ({ ...current, request: event.target.value, confirmed: false }))} />
          <div className="action-row">
            <button type="submit" className="primary" disabled={!!busy || !workspace.request.trim()}>
              {busy === "requirements" ? "正在提取条件…" : sharePreview ? "提取示例条件" : "AI 提取条件"} <ArrowRight size={18} />
            </button>
            <span className="text-xs text-muted">{sharePreview ? "使用预置提取结果，确认后可调整条件和权重" : "点击提取会将这段文字发送给 DeepSeek"}</span>
          </div>
        </form>
        <aside className="sidebar">
          <section>
            <h2>匹配依据</h2>
            <ul className="tips">
              <li><ListFilter size={17} /><div><strong>先看必须满足的条件</strong><p>不满足的房源单列，信息缺失时标记「需核实」。</p></div></li>
              <li><ClipboardList size={17} /><div><strong>再按已满足的偏好计分</strong><p>每项偏好可设 1–5 分，未知项不计分。</p></div></li>
            </ul>
          </section>
          <button className="sample-card contract-sample" type="button" disabled={!!busy} onClick={useSample}>
            <span className="sample-caption"><span><strong>载入虚构示例</strong><small>一组需求和两套候选房源</small></span><ArrowUpRight size={18} /></span>
          </button>
        </aside>
      </div>
      {error && <p className="alert" role="alert">{error}</p>}
      {notice && <p className="mt-3 text-sm text-muted" role="status">{notice}</p>}
      <section className="match-section" ref={conditionRef} tabIndex={-1} aria-labelledby="rule-title">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><h2 id="rule-title">确认匹配条件</h2><p className="mt-1 text-sm text-muted">
            {workspace.confirmed ? "条件已确认，调整有效条件或权重会立即更新结果。" : "核对条件的分类和数值，也可以手动补充。"}
          </p></div>
          <button className="match-secondary" type="button" disabled={!!busy || workspace.rules.length >= 16} onClick={() => replaceRules([...workspace.rules, {
            id: crypto.randomUUID(), field: "rent", operator: "lte", value: "", kind: "required", weight: 2,
          }])}><Plus size={16} />添加条件</button>
        </div>
        {workspace.rules.length > 0 && <div className="mt-4">
          {workspace.rules.map((rule, index) => <RuleEditor key={rule.id} rule={rule} index={index} disabled={!!busy}
            update={updated => replaceRules(workspace.rules.map(item => item.id === rule.id ? updated : item))}
            remove={() => replaceRules(workspace.rules.filter(item => item.id !== rule.id))} />)}
        </div>}
        {workspace.unmapped.length > 0 && <div className="alert">暂无法参与自动匹配，请手动核实
          <ul className="mt-1 list-disc pl-5">{workspace.unmapped.map((item, index) => <li key={index}>{item}</li>)}</ul>
        </div>}
        {!workspace.confirmed && workspace.rules.length > 0 && <button className="primary mt-4" type="button" disabled={!valid || !!busy}
          onClick={() => setWorkspace(current => ({ ...current, confirmed: true }))}>确认条件 <ArrowRight size={17} /></button>}
      </section>
      <section className="match-section" aria-labelledby="candidates-title">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><h2 id="candidates-title">候选房源</h2><p className="mt-1 text-sm text-muted">{sharePreview ? "可以调整房源字段。留空表示未知。" : "留空表示未知。截图会发送给 DeepSeek，通勤时间请手动填写。"}</p></div>
          <button className="match-secondary" type="button" disabled={!!busy} onClick={() => setWorkspace(current => ({
            ...current, candidates: [...current.candidates, { id: crypto.randomUUID(), name: "", values: { ...emptyValues }, confirmed: false }],
          }))}><Plus size={16} />添加房源</button>
        </div>
        <datalist id="match-saved-properties">{propertyNames.map(name => <option key={name} value={name} />)}</datalist>
        {workspace.candidates.length > 0 && <div className="candidate-grid">
          {workspace.candidates.map(candidate => <CandidateEditor key={candidate.id} candidate={candidate}
            locked={!!busy} importing={busy === candidate.id} update={updateCandidate}
            remove={() => setWorkspace(current => ({ ...current, candidates: current.candidates.filter(item => item.id !== candidate.id) }))}
            extract={file => void importScreenshot(candidate, file)} />)}
        </div>}
      </section>
      <section className="match-section" id="match-results" aria-labelledby="match-results-title">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><h2 id="match-results-title">匹配结果</h2>
            <p className="mt-1 text-sm text-muted">{ranked.length ? `已比较 ${ranked.length} 套已确认房源。` : "确认有效条件和至少一套房源后，这里会显示结果。"}
              {pending > 0 && ` ${pending} 套房源待确认。`}</p></div>
          {ranked.length > 0 && <button className="match-secondary" type="button" disabled={!!busy} onClick={() => void persist()}>保存到本机 <ArrowRight size={16} /></button>}
        </div>
        {outcome.map(state => {
          const entries = ranked.filter(item => item.state === state);
          if (!entries.length) return null;
          return <section key={state} className="result-group" data-match-state={state} aria-label={matchStates[state]}>
            <h3>{matchStates[state]} <span>{entries.length} 套</span></h3>
            <div className="candidate-grid">
              {entries.map(item => <article key={item.candidate.id} className="candidate-result">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4>{item.candidate.name}</h4>
                  {state !== "excluded" && item.maximum > 0 && <span className="score-label">偏好 {item.score} / {item.maximum} 分</span>}
                </div>
                <p className="mt-1 text-xs text-muted">可判断的条件 {item.known} / {item.checks.length} 项</p>
                <MatchReasons item={item} />
                <div className="action-row">
                  <button type="button" className="match-secondary" disabled={!!busy} onClick={() => void selectProperty(item)}>选定房源 <ArrowUpRight size={15} /></button>
                  <button type="button" className="match-secondary" disabled={!!busy} onClick={() => void selectProperty(item, "compare")}>看房对比</button>
                  <button type="button" className="match-secondary" disabled={!!busy} onClick={() => void selectProperty(item, "contract")}>审合同</button>
                </div>
              </article>)}
            </div>
          </section>;
        })}
      </section>
      <footer className="site-footer"><span>稳住 · 租房决策助手</span><span>匹配依据为已确认的需求与房源资料</span></footer>
    </main>
  </>;
}
