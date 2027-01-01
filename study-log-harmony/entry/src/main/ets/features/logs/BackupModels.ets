import { DayEntry } from './LogModels';

export interface BackupVersion {
  id: string;
  kind: 'write';
  createdAt: string;
  sizeBytes: number;
  fileName: string;
}

export interface BackupOverview {
  versions?: BackupVersion[];
  unavailable?: number;
  instanceId?: string;
  write: BackupVersion[];
  nextCursor: string | null;
}

export interface BackupPreview {
  instanceId?: string;
  currentFileName?: string;
  currentExists?: boolean;
  dayVersion?: string | null;
  identical?: boolean;
  canRestore?: boolean;
  restoreIssue?: string;
  date: string;
  kind: 'write';
  id: string;
  fileName: string;
  historicalContent: string;
  currentContent: string;
  currentVersion: string | null;
  backupVersion: string;
}

export interface BackupOverviewResponse { backup: BackupOverview; }
export interface BackupPreviewResponse { preview: BackupPreview; }
export interface BackupRestoreResponse { day: DayEntry; }

export interface BackupRestoreRequest {
  instanceId?: string;
  baseFileName?: string;
  dayVersion?: string | null;
  date: string;
  kind: 'write';
  id: string;
  baseVersion: string | null;
  backupVersion: string;
}
