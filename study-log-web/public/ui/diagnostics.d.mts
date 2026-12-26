export type DiagnosticEvent = { schema?: number; version?: string; time?: number; platform?: string; event: string; operation?: string; requestId?: string; flowId?: string; status?: number; code?: number; durationMs?: number; count?: number };
export const DAY: number;
export const EVENTS: string[]; export const OPERATIONS: string[]; export const PLATFORMS: string[];
export function safeId(value: unknown): string;
export function operation(value: unknown): string;
export function cleanEvent(value: unknown, now?: number): DiagnosticEvent | null;
export function prune(rows: DiagnosticEvent[], days: number, maxBytes: number, now?: number): DiagnosticEvent[];
export function exportBundle(rows: DiagnosticEvent[], platform: string, hours?: number, now?: number): { schema: number; platform: string; exportedAt: number; records: DiagnosticEvent[] };
export function createBrowserDiagnosticStore(key: string): {
  record(row: DiagnosticEvent): void;
  flush(): Promise<DiagnosticEvent[]>;
  clear(signal?: AbortSignal): Promise<void>;
  limited(): boolean;
};
