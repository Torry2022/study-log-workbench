import { readFile } from 'node:fs/promises';

export const uiRoot = new URL('../workbench_ui/src/main/ets/', import.meta.url);
export const uiSource = file => new URL(file, uiRoot);
export const readUi = async file => (await readFile(uiSource(file), 'utf8')).replaceAll('\r\n', '\n');
