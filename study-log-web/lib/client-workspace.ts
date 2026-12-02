let current = "";

export function setClientWorkspace(id: string) { current = id; }
export function workspaceStorageKey(key: string) { return current ? key + ":" + current : key; }
export function workspaceHeaders(initial?: HeadersInit, json = false): Headers {
  const headers = new Headers(initial);
  if (json && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  if (current) headers.set("X-Study-Log-Workspace", current);
  return headers;
}
