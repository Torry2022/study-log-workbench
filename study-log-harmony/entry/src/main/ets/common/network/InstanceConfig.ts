export interface FeatureCapability { supported: boolean; configured: boolean; }
export interface TaskCapability extends FeatureCapability { protocolVersion: number; questionEditing?: boolean; }
export interface AiProviderConfiguration { configured: boolean; }
export interface AiConfiguration { provider: AiProviderConfiguration; }
export interface AiSettingsCapability {
  protocolVersion: number;
  readable: boolean;
  writable: boolean;
  reason: string;
  reauthRequired: boolean;
}
export interface InstanceSettingsCapabilities { ai?: AiSettingsCapability; }
export interface InstanceAuthentication { accounts: boolean; }
export interface InstanceFeatures {
  aiWriting: FeatureCapability;
  aiHighlighting: FeatureCapability;
  aiNoteExtraction: FeatureCapability;
  aiTaxonomy: FeatureCapability;
  rag: FeatureCapability;
  ragTasks?: TaskCapability;
}
export interface InstanceCapabilities {
  instanceId: string;
  apiContractVersion: number;
  features: InstanceFeatures;
  aiConfiguration?: AiConfiguration;
  settings?: InstanceSettingsCapabilities;
  serverVersion?: string;
  authentication?: InstanceAuthentication;
}

// The setting is an origin. The application owns the fixed /study-log/api prefix.
export function normalizeInstanceOrigin(input: string, allowLocalHttp: boolean = false): string {
  const match = /^([a-zA-Z]+):\/\/([a-zA-Z0-9.-]+|\[::1\])(?::(\d{1,5}))?(?:\/study-log)?\/?$/.exec(input.trim());
  const scheme = match ? match[1].toLowerCase() : '';
  if (!match || (scheme !== 'http' && scheme !== 'https')) {
    throw new Error('请输入 HTTPS 服务器地址，可包含 /study-log，不含账号或查询参数');
  }
  const host = match[2].toLowerCase();
  if (host.startsWith('.') || host.endsWith('.') || host.includes('..')) throw new Error('服务器地址无效');
  const port = match[3] ? Number(match[3]) : 0;
  if (match[3] && (port < 1 || port > 65535)) throw new Error('端口无效');
  const octets = host.split('.');
  const ipv4 = octets.length === 4 && octets.every((part: string) => /^(0|[1-9][0-9]{0,2})$/.test(part) && Number(part) <= 255);
  const local = host === 'localhost' || host === '[::1]' || (ipv4 && (Number(octets[0]) === 127 ||
    Number(octets[0]) === 10 || (Number(octets[0]) === 192 && Number(octets[1]) === 168) ||
    (Number(octets[0]) === 172 && Number(octets[1]) >= 16 && Number(octets[1]) <= 31)));
  if (scheme === 'http' && (!allowLocalHttp || !local)) throw new Error('HTTP 仅允许明确启用的本地或局域网测试地址');
  return `${scheme}://${host}${port && !((scheme === 'https' && port === 443) || (scheme === 'http' && port === 80)) ? ':' + port : ''}`;
}

function validFeature(feature: FeatureCapability): boolean {
  return !!feature && typeof feature.supported === 'boolean' && typeof feature.configured === 'boolean';
}

export function qaConfigured(capabilities?: InstanceCapabilities): boolean {
  const rag = capabilities?.features.rag;
  return !!rag?.supported && rag.configured;
}

export function validCapabilities(value: InstanceCapabilities): boolean {
  return !!value && value.apiContractVersion === 1 &&
    typeof value.instanceId === 'string' &&
    /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value.instanceId) &&
    (value.authentication === undefined || !!value.authentication && typeof value.authentication.accounts === 'boolean') &&
    !!value.features && validFeature(value.features.aiWriting) && validFeature(value.features.aiHighlighting) &&
    validFeature(value.features.aiNoteExtraction) && validFeature(value.features.aiTaxonomy) &&
    validFeature(value.features.rag) && (value.features.ragTasks === undefined ||
      validFeature(value.features.ragTasks) && Number.isSafeInteger(value.features.ragTasks.protocolVersion) && value.features.ragTasks.protocolVersion > 0 &&
      (value.features.ragTasks.questionEditing === undefined || typeof value.features.ragTasks.questionEditing === 'boolean')) && (value.aiConfiguration === undefined ||
      (!!value.aiConfiguration && !!value.aiConfiguration.provider &&
        typeof value.aiConfiguration.provider.configured === 'boolean'));
}

class ActiveInstance {
  origin: string = '';
  namespace: string = '';
  revision: number = 0;
  capabilities?: InstanceCapabilities;
  credentialId: string = '';
  username: string = '';

  activate(origin: string, namespace: string, capabilities?: InstanceCapabilities, credentialId: string = '', username: string = ''): void {
    this.revision++;
    this.origin = origin;
    this.namespace = namespace;
    this.capabilities = capabilities;
    this.credentialId = credentialId;
    this.username = username;
  }

  apiUrl(path: string): string {
    if (!this.origin || !/^\/[a-z][a-zA-Z0-9/?=&%_.-]*$/.test(path) || path.includes('..')) {
      throw new Error('服务器或接口地址无效');
    }
    return `${this.origin}/study-log/api${path}`;
  }
}

export const activeInstance = new ActiveInstance();
