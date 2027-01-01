import { ApiClient, ApiError } from '../../common/network/ApiClient';
import { activeInstance } from '../../common/network/InstanceConfig';
import { DayResponse, DeleteDayRequest, SaveDayRequest } from './LogModels';

export class LogWriteRepository {
  private transport: ApiClient;
  private namespace: string = activeInstance.namespace;
  private instanceId?: string = activeInstance.capabilities?.instanceId;

  constructor(transport: ApiClient) { this.transport = transport; }

  private checkWorkspace(): void {
    if (this.namespace !== activeInstance.namespace || this.instanceId !== activeInstance.capabilities?.instanceId) {
      throw new ApiError('工作空间已变化，请重新连接', 409, 'instance_changed');
    }
  }

  save(request: SaveDayRequest): Promise<DayResponse> {
    this.checkWorkspace();
    request.instanceId = this.instanceId;
    return this.transport.put<DayResponse>('/logs/day', request);
  }

  delete(request: DeleteDayRequest): Promise<DayResponse> {
    this.checkWorkspace();
    request.instanceId = this.instanceId;
    return this.transport.delete<DayResponse>('/logs/day', request);
  }
}
