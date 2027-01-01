// Stored beside a single dated draft in its existing workspace folder.
export interface LogDraftOrigin {
  date: string;
  fileName: string;
  exists: boolean;
  content: string;
  version: string | null;
}
