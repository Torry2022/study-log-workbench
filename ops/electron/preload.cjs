const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('studyLogDesktop', Object.freeze({ close: () => ipcRenderer.send('workbench:close'),
  diagnostics: Object.freeze({ record: value => ipcRenderer.invoke('diagnostics:record', value), read: hours => ipcRenderer.invoke('diagnostics:read', hours), clear: () => ipcRenderer.invoke('diagnostics:clear') }),
  context: () => ipcRenderer.invoke('workbench:context'), configuration: () => ipcRenderer.invoke('workbench:configuration'),
  configure: value => ipcRenderer.invoke('workbench:configure', value), probe: value => ipcRenderer.invoke('workbench:probe', value), deploymentPreview: () => ipcRenderer.invoke('workbench:deployment-preview'), deploymentRestore: value => ipcRenderer.invoke('workbench:deployment-restore', value), settingsAction: action => ipcRenderer.invoke('workbench:settings-action', action) }));

const draftWrites = new Map();
contextBridge.exposeInMainWorld('studyLogDrafts', Object.freeze({
  list: scope => ipcRenderer.invoke('drafts:list', scope),
  write: async draft => {
    await ipcRenderer.invoke('drafts:write', draft);
    draftWrites.set(JSON.stringify([draft.scope, draft.id]), draft.updatedAt);
  },
  remove: async (scope, id, updatedAt) => {
    // Older servers omit the timestamp for a draft written by this page.
    const key = JSON.stringify([scope, id]);
    const version = updatedAt ?? draftWrites.get(key);
    await ipcRenderer.invoke('drafts:remove', scope, id, version);
    if (draftWrites.get(key) === version) draftWrites.delete(key);
  }
}));

window.addEventListener('DOMContentLoaded', () => {
  const update = () => ipcRenderer.send('workbench:theme', document.documentElement.dataset.theme);
  new MutationObserver(update).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  update();
});

ipcRenderer.on("workbench:help", () => window.dispatchEvent(new Event("study-log:help")));
ipcRenderer.on("workbench:settings", () => {
  const event = new Event("study-log:settings", { cancelable: true });
  window.dispatchEvent(event);
  if (!event.defaultPrevented) ipcRenderer.send("workbench:settings-unavailable");
});
