export type AiSettingsCapability = {
  protocolVersion: number;
  readable: boolean;
  writable: boolean;
  reauthRequired: boolean;
  reason: string;
};

export function aiSettingsAccess(ai?: AiSettingsCapability) {
  if (ai?.protocolVersion !== 1 || ai.readable !== true || typeof ai.writable !== "boolean" ||
      typeof ai.reason !== "string" || typeof ai.reauthRequired !== "boolean") return "";
  return ai.writable && ai.reauthRequired ? "edit" : "view";
}

export type AiSettingsSummary = {
  instanceId: string;
  revision: number;
  operationId: string | null;
  provider: "deepseek" | "custom";
  endpointDisplay: string;
  hasEndpoint: boolean;
  model: string;
  hasKey: boolean;
  lightModel: string;
  contextWindowTokens: string;
  thinking: string;
  toolCallingVerified: boolean;
  statusVerificationEnabled: boolean;
};

type SettingsDraft = {
  provider: AiSettingsSummary["provider"];
  endpoint: string;
  keyChanged: boolean;
  model: string;
  lightModel: string;
  contextWindowTokens?: string;
  thinking?: string;
};

export function aiSettingsState(saved: AiSettingsSummary, draft: SettingsDraft) {
  const provider = saved.hasEndpoint ? saved.provider : "deepseek";
  const targetChanged = draft.provider !== provider || Boolean(draft.endpoint.trim()) || draft.model.trim() !== saved.model;
  const capacity = draft.contextWindowTokens ?? (targetChanged ? "" : saved.contextWindowTokens || "");
  const dirty = targetChanged || draft.keyChanged || draft.lightModel.trim() !== (saved.lightModel || "") ||
    capacity.trim() !== (saved.contextWindowTokens || "") ||
    (draft.thinking !== undefined && draft.thinking !== (saved.thinking || ""));
  return { dirty, capacity };
}

export function validAiEndpoint(value: string, local: boolean) {
  if (/[\s\\#]/.test(value) || !/^https?:\/\//i.test(value)) return false;
  try {
    const url = new URL(value);
    return !url.username && !url.password && (url.protocol === "https:" || local && url.protocol === "http:");
  } catch { return false; }
}
