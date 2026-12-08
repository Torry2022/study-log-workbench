import { util } from '@kit.ArkTS';
import { cryptoFramework } from '@kit.CryptoArchitectureKit';
import { ApiClient, ApiError } from './ApiClient';
import { activeInstance } from './InstanceConfig';
import { ReadCancellation } from './ReadCancellation';
import { instanceStore } from '../storage/InstanceStore';

export interface PlatformModel { id: string; name: string; }
interface ModelAccess { models: PlatformModel[]; remainingMicroCny: number; }
interface OperationFailure { code: string; message: string; status: number; }
interface Operation<T> { id: string; modelId: string; state: string; result: T | null; error: OperationFailure | null; }
interface OperationResponse<T> { operation: Operation<T>; }
interface PendingOperation { id: string; fingerprint: string; }
export interface AiOperationStorage {
  readAiOperation(namespace: string, feature: string): Promise<string>;
  writeAiOperation(namespace: string, feature: string, raw: string): Promise<void>;
}
class EmptyAction {}
const uuid = (value: string): boolean => /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value);

@Observed
export class PlatformAiController {
  hosted: boolean = false;
  models: PlatformModel[] = [];
  selected: string = '';
  remaining: number = -1;
  loading: boolean = false;
  error: string = '';
  running: boolean = false;
  private revision: number = 0;
  private transport: ApiClient;
  private storage: AiOperationStorage;
  private reading?: ReadCancellation;
  private runningId: string = '';
  private runningBinding: string = '';
  private runningInstance: string = '';

  constructor(transport: ApiClient, storage: AiOperationStorage = instanceStore) {
    this.transport = transport; this.storage = storage;
    this.hosted = activeInstance.capabilities?.authentication?.accounts === true;
  }
  issue(): string {
    if (!this.hosted) return '';
    return this.error || (this.loading ? '正在读取模型与额度' : !this.models.length ? '暂无可用模型，请联系维护者分配' :
      !this.models.some((model: PlatformModel) => model.id === this.selected) ? '请选择模型' : this.remaining === 0 ? '本月额度已用完' : '');
  }
  async load(): Promise<void> {
    this.hosted = activeInstance.capabilities?.authentication?.accounts === true;
    if (!this.hosted) return;
    const revision = ++this.revision, binding = this.transport.getConnectionBinding();
    this.loading = true;
    try {
      const access = await this.transport.get<ModelAccess>('/rag/models');
      if (revision !== this.revision || binding !== this.transport.getConnectionBinding()) return;
      if (!access || !Array.isArray(access.models) || !access.models.every((model: PlatformModel) => uuid(model.id) && typeof model.name === 'string') ||
        !Number.isSafeInteger(access.remainingMicroCny) || access.remainingMicroCny < 0) throw new Error('模型列表格式异常');
      this.models = access.models; this.remaining = access.remainingMicroCny; this.error = '';
      if (!access.models.some((model: PlatformModel) => model.id === this.selected)) this.selected = access.models[0]?.id || '';
    } catch (error) {
      if (revision !== this.revision || binding !== this.transport.getConnectionBinding()) return;
      this.models = []; this.selected = ''; this.remaining = -1; this.error = '读取可用模型失败，请重试';
    } finally { if (revision === this.revision) this.loading = false; }
  }
  dispose(): void { this.revision++; this.reading?.cancel(); this.reading = undefined; this.loading = false; this.running = false; this.runningId = ''; }
  cancel(): void {
    this.reading?.cancel();
    if (this.runningId && this.runningBinding === this.transport.getConnectionBinding()) {
      this.transport.postForInstance<EmptyAction>(`/ai/operations/${this.runningId}/cancel`, new EmptyAction(), this.runningInstance).catch(() => {});
    }
  }
  async request<T>(path: string, body: object): Promise<T> {
    if (!this.hosted) return this.transport.post<T>(path, body);
    if (this.running) throw new Error('请等待当前操作完成');
    if (this.issue()) throw new Error(this.issue());
    const binding = this.transport.getConnectionBinding(), namespace = activeInstance.namespace;
    const instance = activeInstance.capabilities?.instanceId || '', model = this.selected;
    const cancellation = new ReadCancellation(); this.reading = cancellation; this.running = true;
    const check = (): void => { cancellation.check(); if (binding !== this.transport.getConnectionBinding() || namespace !== activeInstance.namespace) throw new Error('会话已切换，请重新操作'); };
    try {
      const hash = cryptoFramework.createMd('SHA256');
      await hash.update({ data: new util.TextEncoder().encodeInto(JSON.stringify([model, body])) });
      const digest = await hash.digest();
      const fingerprint = Array.from(digest.data).map((value: number) => value.toString(16).padStart(2, '0')).join('');
      check();
      const raw = await this.storage.readAiOperation(namespace, path); check();
      let previous: PendingOperation | undefined;
      try { if (raw) previous = JSON.parse(raw) as PendingOperation; } catch (_) {}
      const id = previous && uuid(previous.id) && previous.fingerprint === fingerprint ? previous.id : util.generateRandomUUID().toLowerCase();
      await this.storage.writeAiOperation(namespace, path, JSON.stringify({ id, fingerprint } as PendingOperation)); check();
      this.runningId = id; this.runningBinding = binding; this.runningInstance = instance;
      let response = await this.transport.postAiForInstance<OperationResponse<T>>(path, body, instance, { id, model }, cancellation);
      check();
      while (true) {
        const operation = response?.operation;
        if (!operation || operation.id !== id || operation.modelId !== model || !['queued', 'running', 'completed', 'failed', 'cancelled'].includes(operation.state))
          throw new Error('操作结果尚待确认，请重试原操作');
        if (['completed', 'failed', 'cancelled'].includes(operation.state)) {
          await this.storage.writeAiOperation(namespace, path, ''); check();
          if (operation.state !== 'completed' || operation.result === null)
            throw new ApiError(operation.error?.message || '操作已结束，请重新发起', operation.error?.status || 500, operation.error?.code || 'AI_OPERATION_FAILED');
          return operation.result;
        }
        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(() => { cancellation.release(); resolve(); }, 500);
          cancellation.bind(() => { clearTimeout(timer); reject(new Error('读取已取消')); });
        }); check();
        response = await this.transport.getForInstance<OperationResponse<T>>(`/ai/operations/${id}`, instance, cancellation); check();
      }
    } finally {
      if (this.reading === cancellation) { this.reading = undefined; this.runningId = ''; this.running = false; }
      if (binding === this.transport.getConnectionBinding()) this.load();
    }
  }
}
