"use client";

import { Check, ImagePlus, X } from "lucide-react";
import {
  fieldDetails, isKnownValue, matchFields, operators, type Candidate, type ListingValues, type MatchField, type Rule,
} from "../../lib/matching";

import { sharePreview } from "../../lib/share-preview";

function ValueInput({ field, value, label, onChange, disabled, rule }: {
  field: MatchField;
  value: string;
  label: string;
  onChange: (value: string) => void;
  disabled: boolean;
  rule?: boolean;
}) {
  const { label: name, unit, options } = fieldDetails[field];
  if (options) return <select className="field" aria-label={label} disabled={disabled} value={value} onChange={event => onChange(event.target.value)}>
    <option value="">{rule ? `选择${name}` : "未知"}</option>
    {options.map(option => <option key={option}>{option}</option>)}
  </select>;
  return <input className="field" aria-label={label} value={value} disabled={disabled}
    inputMode={unit ? "decimal" : "text"} maxLength={unit ? 12 : 100}
    placeholder={rule && field === "area" ? "例如 西湖区、拱墅区" : unit || name}
    onChange={event => { if (!unit || /^\d*(\.\d*)?$/.test(event.target.value)) onChange(event.target.value); }} />;
}

export function RuleEditor({ rule, index, disabled, update, remove }: {
  rule: Rule;
  index: number;
  disabled: boolean;
  update: (value: Rule) => void;
  remove: () => void;
}) {
  const noun = `第 ${index + 1} 条`;
  const numeric = Boolean(fieldDetails[rule.field].unit);
  return <div className="rule-row">
    <select className="field rule-field" aria-label={noun + "字段"} value={rule.field} disabled={disabled} onChange={event => {
      const field = event.target.value as MatchField;
      update({ ...rule, field, operator: fieldDetails[field].unit ? "lte" : "eq", value: "" });
    }}>
      {matchFields.map(field => <option value={field} key={field}>{fieldDetails[field].label}</option>)}
    </select>
    <select className="field rule-kind" aria-label={noun + "分类"} value={rule.kind} disabled={disabled}
      onChange={event => update({ ...rule, kind: event.target.value as Rule["kind"] })}>
      <option value="required">必须满足</option><option value="preferred">偏好</option>
    </select>
    <select className="field rule-operator" aria-label={noun + "比较方式"} value={rule.operator} disabled={disabled || !numeric}
      onChange={event => update({ ...rule, operator: event.target.value as Rule["operator"] })}>
      {Object.entries(operators).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
    </select>
    <div className="rule-value"><ValueInput field={rule.field} label={noun + "目标值"} value={rule.value} disabled={disabled} rule
      onChange={value => update({ ...rule, value })} /></div>
    <div className="rule-weight">
      {rule.kind === "preferred" && <select className="field" aria-label={noun + "偏好权重"} value={rule.weight} disabled={disabled}
        onChange={event => update({ ...rule, weight: Number(event.target.value) })}>
        {[1, 2, 3, 4, 5].map(weight => <option value={weight} key={weight}>{weight} 分</option>)}
      </select>}
    </div>
    <button className="plain rule-remove" type="button" aria-label={`删除${noun}条件`} disabled={disabled} onClick={remove}><X size={17} /></button>
  </div>;
}

export function CandidateEditor({ candidate, locked, importing, update, remove, extract }: {
  candidate: Candidate;
  locked: boolean;
  importing: boolean;
  update: (candidate: Candidate) => void;
  remove: () => void;
  extract: (file: File) => void;
}) {
  const badValues = matchFields.some(field => candidate.values[field].trim() && !isKnownValue(field, candidate.values[field]));
  function updateValue(field: MatchField, value: string) {
    const values: ListingValues = { ...candidate.values, [field]: value };
    update({ ...candidate, values, confirmed: false });
  }

  return <article className="candidate-editor" aria-label={candidate.name || "新候选房源"}>
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0 flex-1">
        <label className="field-label" htmlFor={candidate.id + "-name"}>房源名称</label>
        <input className="field" id={candidate.id + "-name"} list="match-saved-properties" value={candidate.name}
          maxLength={60} disabled={locked} placeholder="例如 云栖里" onChange={event => update({ ...candidate, name: event.target.value, confirmed: false })} />
      </div>
      <button className="plain mt-7 p-1" type="button" aria-label={`删除${candidate.name || "候选房源"}`} disabled={locked} onClick={remove}><X size={18} /></button>
    </div>
    <div className="candidate-fields">
      {matchFields.map(field => <div className="min-w-0" key={field}>
        <span className="field-label">{fieldDetails[field].label}</span>
        <ValueInput field={field} label={fieldDetails[field].label} value={candidate.values[field]} disabled={locked}
          onChange={value => updateValue(field, value)} />
      </div>)}
    </div>
    <div className="action-row">
      {!sharePreview && <label className={`match-secondary import-control ${locked ? "opacity-60" : ""}`}>
        <input className="sr-only" type="file" aria-label="识别房源截图" disabled={locked} accept="image/jpeg,image/png,image/webp"
          onChange={event => {
            const file = event.currentTarget.files?.[0];
            if (file) extract(file);
            event.currentTarget.value = "";
          }} />
        <ImagePlus size={16} />{importing ? "正在识别截图…" : "识别房源截图"}
      </label>}
      {candidate.confirmed ? <span className="confirmed-label"><Check size={16} /> 已确认</span> :
        <button className="match-secondary" type="button" disabled={locked || badValues || !candidate.name.trim()}
          onClick={() => update({ ...candidate, name: candidate.name.trim(), confirmed: true })}>确认房源</button>}
    </div>
    {badValues && <p className="mt-2 text-xs text-accent">请填写大于零的有效数值，未知字段可留空。</p>}
  </article>;
}
