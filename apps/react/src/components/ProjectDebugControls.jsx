import { useState } from 'react';
import { Button, Select, SelectItem } from '@carbon/react';
import { PROJECT_EVENT_TYPES } from '../services/project-entry.js';

const stages = {
  new: '企画作成直後',
  issued: '応募リンク発行直後',
  recruiting: '募集受付中',
  closed: '締切後・参加者確定前',
  confirmed: '参加者確定・発表前',
  prep: '当日の準備中',
  expenses: '車の費用入力前',
  collection: '集金中',
  funding: '部費の受け取り待ち',
  payout: 'ドライバーへの支払い待ち',
  complete: '精算完了',
};

const expandedKey = 'sanpo-debug-controls-expanded';

export default function ProjectDebugControls({ scenario }) {
  const [expanded, setExpanded] = useState(() => sessionStorage.getItem(expandedKey) === '1');
  function rememberExpansion(event) {
    const open = event.currentTarget.open;
    setExpanded(open);
    if (open) sessionStorage.setItem(expandedKey, '1');
    else sessionStorage.removeItem(expandedKey);
  }
  return <details className="project-debug-controls" open={expanded} onToggle={rememberExpansion}>
    <summary>デバッグ用の企画・段階を選ぶ</summary>
    <div className="project-debug-controls__actions">
      <Select id="debug-event-type" labelText="企画の種類" size="sm" value={scenario.eventType}
        onChange={event => scenario.open(event.target.value, scenario.stage)}>
        {Object.entries(PROJECT_EVENT_TYPES).map(([type, label]) => <SelectItem key={type} value={type} text={label} />)}
      </Select>
      <Select id="debug-stage" labelText="進み具合" size="sm" value={scenario.stage}
        onChange={event => scenario.open(scenario.eventType, event.target.value)}>
        {Object.entries(stages).map(([stage, label]) => <SelectItem key={stage} value={stage} text={label} />)}
      </Select>
      <Button kind="tertiary" size="sm" onClick={() => scenario.reset()}>企画作成直後に戻す</Button>
    </div>
  </details>;
}
