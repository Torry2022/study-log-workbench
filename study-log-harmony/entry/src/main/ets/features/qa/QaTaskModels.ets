import { RagChatMessage, RagCitation, RagSession } from './QaModels';

export interface QaTaskSubmission {
  modelId?: string;
  submissionId: string;
  sessionId: string;
  baseVersion: string | null;
  question: string;
  mode: string;
  replaceLast?: boolean;
  retryTaskId?: string;
  editMessageId?: string;
  cancelRequested?: boolean;
}
interface QaDateRange {
  dateFrom: string;
  dateTo: string;
}

interface QaEvidenceScope {
  dateFrom?: string;
  dateTo?: string;
  ranges?: QaDateRange[];
  coverage: string;
}

export function qaPeriodLabel(scope?: QaEvidenceScope): string {
  if (!scope?.dateFrom || !scope.dateTo) return '';
  const ranges: QaDateRange[] = scope.ranges?.length ? scope.ranges : [{ dateFrom: scope.dateFrom, dateTo: scope.dateTo }];
  if (!Array.isArray(ranges) || !ranges.every((range: QaDateRange) => !!range &&
    /^\d{4}-\d{2}-\d{2}$/.test(range.dateFrom) && /^\d{4}-\d{2}-\d{2}$/.test(range.dateTo) && range.dateFrom <= range.dateTo)) return '';
  const dates = ranges.map((range: QaDateRange) => range.dateFrom === range.dateTo ? range.dateFrom : `${range.dateFrom} 至 ${range.dateTo}`);
  return '日志范围 ' + dates.join('、') + (scope.coverage === 'partial' ? '，未完整读取' : '');
}

export interface QaTaskSummary {
  evidenceScope?: QaEvidenceScope;
  questionMessageId?: string;
  applicable?: boolean;
  id: string;
  submissionId: string;
  sessionId: string;
  createdAt: string;
  updatedAt: string;
  revision: number;
  state: string;
  saveState: string;
}
export interface QaTaskResult { evidenceScope?: QaEvidenceScope; answer: string; citations: RagCitation[]; groundingWarning?: string; }
export interface QaTask extends QaTaskSummary {
  editMessageId?: string;
  questionMessageId?: string;
  previousAnswer?: RagChatMessage;
  question: string;
  mode: string;
  replaceLast: boolean;
  partial: string;
  stage: string;
  error: string;
  saveError: string;
  result: QaTaskResult | null;
}
export interface QaTaskResponse { task: QaTask; }
export interface QaTaskListResponse { tasks: QaTaskSummary[]; }
export interface QaAnswerMessage extends RagChatMessage {
  periodScope?: QaEvidenceScope;
  questionCreatedAt?: string;
  questionId?: string;
  versions?: string[];
  versionIndex?: number;
  taskId?: string;
  saveError?: string;
  canSave?: boolean;
  canRegenerate?: boolean;
  canRetry?: boolean;
  canDiscard?: boolean;
}
export interface QaTaskStorage {
  read: () => Promise<string>; write: (raw: string) => Promise<void>;
  readLegacy?: () => Promise<string>; clearLegacy?: () => Promise<void>;
}

export function taskActive(task: QaTaskSummary): boolean { return task.applicable !== false && (task.state === 'queued' || task.state === 'running'); }
export function taskRetained(task: QaTaskSummary): boolean {
  return task.applicable !== false && (taskActive(task) || task.state === 'succeeded' && task.saveState !== 'saved' && task.saveState !== 'deleted');
}
export function latestTask(tasks: QaTask[], sessionId: string): QaTask | undefined {
  let latest: QaTask | undefined;
  tasks.forEach((task: QaTask) => {
    if (task.applicable !== false && task.sessionId === sessionId && (!latest || `${task.createdAt}:${task.id}` > `${latest.createdAt}:${latest.id}`)) latest = task;
  });
  return latest;
}
export function validTaskSummary(task: QaTaskSummary): boolean {
  const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
  return !!task && uuid.test(task.id) && uuid.test(task.sessionId) && uuid.test(task.submissionId) &&
    (task.applicable === undefined || typeof task.applicable === 'boolean') &&
    Number.isSafeInteger(task.revision) && task.revision > 0 && typeof task.createdAt === 'string' && typeof task.updatedAt === 'string' &&
    ['queued', 'running', 'succeeded', 'failed', 'cancelled', 'interrupted'].includes(task.state) &&
    ['pending', 'saved', 'conflict', 'error', 'deleted'].includes(task.saveState);
}
export function validTask(task: QaTask): boolean {
  return validTaskSummary(task) && typeof task.question === 'string' && typeof task.partial === 'string' &&
    (task.editMessageId === undefined || typeof task.editMessageId === 'string' && !!task.editMessageId.trim() && task.editMessageId.length <= 120 && !task.replaceLast) &&
    (task.questionMessageId === undefined || typeof task.questionMessageId === 'string' && task.questionMessageId.length > 0 && task.questionMessageId.length <= 120) &&
    (task.previousAnswer === undefined || !!task.previousAnswer && task.previousAnswer.role === 'assistant' &&
      typeof task.previousAnswer.id === 'string' && task.previousAnswer.id.length > 0 && typeof task.previousAnswer.content === 'string' &&
      (task.previousAnswer.citations === undefined || Array.isArray(task.previousAnswer.citations))) &&
    typeof task.stage === 'string' && typeof task.error === 'string' && typeof task.saveError === 'string' &&
    typeof task.replaceLast === 'boolean' && ['logs_only', 'logs_and_general'].includes(task.mode) &&
    (task.result === null || !!task.result && typeof task.result.answer === 'string' && Array.isArray(task.result.citations)) &&
    (task.state !== 'succeeded' || !!task.result?.answer.trim());
}
export function taskMessages(task: QaTask, session?: RagSession, historical: boolean = false): RagChatMessage[] {
  if (historical) session = undefined;
  if (task.saveState === 'saved' && session) return session.messages;
  const previous = session?.messages || [];
  const editIndex = task.editMessageId ? previous.findIndex((message: RagChatMessage) => message.role === 'user' && message.id === task.editMessageId) : -1;
  return [...(editIndex >= 0 ? previous.slice(0, editIndex) : task.replaceLast ? previous.slice(0, -2) : previous),
    { id: task.questionMessageId || `${task.id}:user`, role: 'user', content: task.question },
    { id: `${task.id}:assistant`, role: 'assistant', content: task.result?.answer || task.partial,
      status: taskActive(task) ? 'streaming' : task.state === 'succeeded' ? 'complete' : task.state === 'cancelled' ? 'stopped' : 'error',
      citations: task.result?.citations || [], groundingWarning: task.result?.groundingWarning,
      error: task.state === 'failed' || task.state === 'interrupted' ? task.error || '问答中断，请重试' : undefined }];
}
