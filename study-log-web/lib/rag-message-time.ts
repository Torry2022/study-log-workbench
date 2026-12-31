import type { RagTask, RagTaskSummary } from './rag-task-types.ts';

/** Regenerations and retries cannot supply the original question's creation time. */
export function originalRagMessageTimes(tasks: Iterable<Pick<RagTask, 'id' | 'createdAt' | 'questionMessageId' | 'replaceLast'>>): ReadonlyMap<string, string> {
  const times = new Map<string, string>();
  for (const task of tasks) {
    const id = task.questionMessageId || `${task.id}:user`;
    if (task.replaceLast || id !== `${task.id}:user` || !Number.isFinite(Date.parse(task.createdAt))) continue;
    times.set(id, task.createdAt);
  }
  return times;
}

// Attach range labels to the displayed answer ID only. Never write them into the saved conversation.
export function ragPeriodLabel(scope?: RagTaskSummary['evidenceScope']): string {
  if (!scope?.dateFrom || !scope.dateTo) return '';
  const ranges = scope.ranges?.length ? scope.ranges : [{ dateFrom: scope.dateFrom, dateTo: scope.dateTo }];
  if (!Array.isArray(ranges) || !ranges.every(range => /^\d{4}-\d{2}-\d{2}$/.test(range?.dateFrom) &&
      /^\d{4}-\d{2}-\d{2}$/.test(range.dateTo) && range.dateFrom <= range.dateTo)) return '';
  const dates = ranges.map(({ dateFrom, dateTo }) => dateFrom === dateTo ? dateFrom : `${dateFrom} 至 ${dateTo}`);
  return '日志范围 ' + dates.join('、') + (scope.coverage === 'partial' ? '，未完整读取' : '');
}

export function ragSessionTimes(tasks: RagTaskSummary[], sessionId: string) {
  const questionTimes: Record<string, string> = {};
  const answerPeriods: Record<string, string> = {};
  for (const task of tasks) {
    if (task.applicable === false || task.sessionId !== sessionId) continue;
    if (Number.isFinite(Date.parse(task.createdAt))) questionTimes[`${task.id}:user`] = task.createdAt;
    const period = ragPeriodLabel(task.evidenceScope);
    if (period) answerPeriods[`${task.id}:assistant`] = period;
  }
  return { questionTimes, answerPeriods };
}

export function withAnswerPeriods<T extends { role: string; id: string }>(messages: T[], tasks: Iterable<RagTask>,
  sessionId: string, saved: Record<string, string>) {
  const periods = { ...saved };
  for (const task of tasks) {
    if (task.sessionId !== sessionId) continue;
    const id = `${task.id}:assistant`;
    if (task.applicable === false) delete periods[id];
    else if (task.result?.evidenceScope) periods[id] = ragPeriodLabel(task.result.evidenceScope);
  }
  return messages.map(message => message.role === 'assistant' && periods[message.id]
    ? { ...message, periodLabel: periods[message.id] } : message);
}

export function ragTimeLabel(date: Date, now: Date = new Date()): string {
  const shanghai = new Date(date.getTime() + 8 * 60 * 60_000);
  const today = new Date(now.getTime() + 8 * 60 * 60_000);
  const days = Math.floor(today.getTime() / 86_400_000) - Math.floor(shanghai.getTime() / 86_400_000);
  const clock = `${String(shanghai.getUTCHours()).padStart(2, "0")}:${String(shanghai.getUTCMinutes()).padStart(2, "0")}`;
  const day = days === 0 ? "今天" : days === 1 ? "昨天" : days > 1 && days < 7 ?
    `星期${"日一二三四五六"[shanghai.getUTCDay()]}` :
    `${shanghai.getUTCFullYear() === today.getUTCFullYear() ? "" : `${shanghai.getUTCFullYear()}年`}${shanghai.getUTCMonth() + 1}月${shanghai.getUTCDate()}日`;
  return `${day} ${clock}`;
}

const day = (time: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(time));
export function ragTimeSeparators(ids: string[], times: ReadonlyMap<string, string>, now: Date = new Date()): ReadonlyMap<string, { time: string; label: string }> {
  const separators = new Map<string, { time: string; label: string }>();
  let previous: string | undefined;
  for (const id of ids) {
    const time = times.get(id);
    if (!time || !Number.isFinite(Date.parse(time))) continue;
    const crossDay = !previous || day(previous) !== day(time);
    if (crossDay || Date.parse(time) - Date.parse(previous!) >= 30 * 60_000) {
      const clock = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(time));
      separators.set(id, { time, label: crossDay ? ragTimeLabel(new Date(time), now) : clock });
    }
    previous = time;
  }
  return separators;
}
