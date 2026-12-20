import { conditionStates, displayValue, fieldDetails, operators } from "../../lib/matching";
import type { MatchSnapshot } from "../../lib/property";

export default function MatchReasons({ item }: { item: MatchSnapshot }) {
  return <dl className="reason-list">
    {item.checks.map(({ rule, actual, result }) => <div className="reason-row" key={rule.id}>
      <dt className="min-w-0">
        <strong>{fieldDetails[rule.field].label} <span className="font-normal">{operators[rule.operator]} {displayValue(rule.field, rule.value)}</span></strong>
        <small>{rule.kind === "required" ? "必须满足" : `偏好 · ${rule.weight} 分`}　{actual ? `房源填写 ${displayValue(rule.field, actual)}` : "房源信息待补充"}</small>
      </dt>
      <dd data-condition={result}>{conditionStates[result]}</dd>
    </div>)}
  </dl>;
}
