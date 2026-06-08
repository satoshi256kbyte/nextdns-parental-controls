/** スケジュール設定ファイルのルート型（実行時に組み立てる完全版） */
export interface ScheduleConfig {
  profileId: string;
  schedules: DomainSchedule[];
}

/** 設定ファイルの構造（全ドメイン共通の時間帯） */
export interface ScheduleFileConfig {
  windows: TimeWindow[];
}

/** ドメインごとのスケジュール定義 */
export interface DomainSchedule {
  domain: string;
  windows: TimeWindow[];
}

/** ブロック時間帯の定義 */
export interface TimeWindow {
  startTime: string; // "HH:mm" 形式（Asia/Tokyo）
  endTime: string;   // "HH:mm" 形式（Asia/Tokyo）
}

/** スケジュール判定結果 */
export interface EvaluationResult {
  domain: string;
  expectedActive: boolean;
}

/** 個別ドメインの処理結果 */
export interface DomainProcessResult {
  domain: string;
  previousActive: boolean;
  expectedActive: boolean;
  action: 'updated' | 'skipped' | 'error';
  error?: string;
}

/** スケジューラー全体の実行結果 */
export interface ExecutionResult {
  executedAt: string;       // ISO 8601
  totalDomains: number;
  updated: number;
  skipped: number;
  errors: number;
  details: DomainProcessResult[];
}

/** リトライ設定 */
export interface RetryConfig {
  maxRetries: number;
  baseDelayMs: number;
  maxDelayMs: number;
}

/** APIクライアントエラー種別 */
export type ApiErrorType =
  | 'network_error'
  | 'server_error'
  | 'authentication_error'
  | 'not_found_error'
  | 'unknown_error';
