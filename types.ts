export interface RawRow {
  [key: string]: any;
}

export interface ComparisonResult {
  headers: string[];
  rows: RawRow[];
  unmatchedRows: RawRow[];
  matchCount: number;
}

export interface HistoryItem {
  id: string;
  timestamp: number;
  fileName1: string;
  fileName2: string;
  result: ComparisonResult;
}