import { rcp } from '@kit.RemoteCommunicationKit';
import { ApiError } from './ApiClient';
import { InstanceCapabilities, normalizeInstanceOrigin, validCapabilities } from './InstanceConfig';
import { ReadCancellation } from './ReadCancellation';

export interface ConnectionInput { origin: string; password: string; localHttp: boolean; username?: string; }
export interface ConnectionCandidate { origin: string; localHttp: boolean; token: string; capabilities: InstanceCapabilities; username?: string; }
interface LoginResult { ok: boolean; token: string; expiresAt: string; workspace?: string; }
interface LoginState { authenticated: boolean; accounts?: boolean; }
interface Credentials { password: string; username?: string; }

export class ConnectionProbe {
  async usesAccounts(origin: string, localHttp: boolean, cancellation: ReadCancellation): Promise<boolean> {
    const state = await this.request<LoginState>(normalizeInstanceOrigin(origin, localHttp), '/auth/me', '', '', cancellation);
    if (!state || typeof state.authenticated !== 'boolean') throw new Error('服务器登录响应无效');
    return state.accounts === true;
  }

  async check(input: ConnectionInput, cancellation: ReadCancellation): Promise<ConnectionCandidate> {
    const origin = normalizeInstanceOrigin(input.origin, input.localHttp);
    const accounts = await this.usesAccounts(origin, input.localHttp, cancellation);
    const username = (input.username || '').trim();
    if (accounts && !username) throw new Error('请输入账号');
    if (!input.password) throw new Error('请输入访问密码');
    const login = await this.request<LoginResult>(origin, '/auth/app-login', '', input.password, cancellation, accounts ? username : '');
    if (!login || login.ok !== true || typeof login.token !== 'string' || !login.token ||
      !Number.isFinite(Date.parse(login.expiresAt)) || Date.parse(login.expiresAt) <= Date.now()) {
      throw new Error('服务器登录响应无效');
    }
    const capabilities = await this.request<InstanceCapabilities>(origin, '/capabilities', login.token, '', cancellation);
    if (!validCapabilities(capabilities)) throw new Error('服务器不支持当前客户端接口');
    if (accounts && login.workspace !== capabilities.instanceId) throw new Error('服务器登录响应无效');
    const candidate: ConnectionCandidate = { origin, localHttp: input.localHttp, token: login.token, capabilities };
    if (accounts) candidate.username = username;
    return candidate;
  }

  private async request<T>(origin: string, path: string, token: string, password: string,
    cancellation: ReadCancellation, username: string = ''): Promise<T> {
    cancellation.check();
    const session = rcp.createSession({ requestConfiguration: {
      transfer: { autoRedirect: false, timeout: { connectMs: 5000, transferMs: 10000 } }
    } });
    const headers: rcp.RequestHeaders = { accept: 'application/json', 'content-type': 'application/json' };
    if (token) headers['authorization'] = `Bearer ${token}`;
    const credentials: Credentials = { password };
    if (username) credentials.username = username;
    const request = new rcp.Request(origin + '/study-log/api' + path, password ? 'POST' : 'GET', headers,
      password ? JSON.stringify(credentials) : undefined);
    cancellation.bind(() => { try { session.cancel(request); } catch (_) {} });
    try {
      const response = await session.fetch(request).catch(() => { throw new Error('无法连接服务器，请检查地址、网络和 HTTPS 证书'); });
      cancellation.check();
      const status = response.statusCode;
      if (status < 200 || status >= 300) {
        let message = '无法连接工作台，请检查服务器地址后重试';
        if (status === 429) message = '操作过于频繁，请稍后重试';
        else if (status >= 500) message = '登录服务暂时不可用，请稍后重试';
        else if (path === '/auth/app-login' && status === 401) message = username ? '请检查账号和密码' : '密码错误，请重新输入';
        throw new ApiError(message, status);
      }
      try { return JSON.parse(response.toString() || '') as T; }
      catch (_) { throw new Error('服务器响应格式异常'); }
    } finally { cancellation.release(); session.close(); }
  }
}
