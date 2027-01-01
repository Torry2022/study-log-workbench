export interface MonthSummary {
  id: string;
  label: string;
  dayCount: number;
  firstDate: string | null;
  lastDate: string | null;
}

export interface DaySummary {
  date: string;
  month: string;
  fileName: string;
  headings: string[];
  preview: string;
}

export interface DayEntry extends DaySummary {
  instanceId?: string;
  exists: boolean;
  content: string;
  version: string | null;
  updatedAt: string | null;
}

export interface MonthsResponse { months: MonthSummary[]; }
export interface DaysResponse { days: DaySummary[]; }
export interface DayResponse { day: DayEntry; }

export interface SaveDayRequest {
  baseFileName?: string;
  instanceId?: string;
  date: string;
  content: string;
  baseVersion: string | null;
}

export interface DeleteDayRequest {
  baseFileName?: string;
  instanceId?: string;
  date: string;
  baseVersion: string;
}

export interface LogSearchResult {
  date: string;
  headings?: string[];
  matches: string[];
  heading?: string;
  sectionIndex?: number;
  hitLine?: number;
  hitCount?: number;
  sourceOnly?: boolean;
  dayFingerprint?: string;
}

export interface LogSourceTarget {
  returnPosition?: string;
  returnSplit?: boolean;
  searchSection?: LogSearchResult;
  query?: string;
  headingsOnly?: boolean;
  ignoreCase?: boolean;
  date: string;
  heading: string;
  headingIndex: number;
  headingId: string;
  kind: string;
}
