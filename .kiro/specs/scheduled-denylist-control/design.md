# Design Document: Scheduled Denylist Control

## Overview

本設計書は、NextDNS拒否リスト（Denylist）のactive状態をスケジュールに基づいて自動制御するシステムの詳細設計を定義する。

### 設計方針

- **シンプルさ優先**: 小規模な個人運用のため、過度な抽象化を避けシンプルな構成とする
- **テスタビリティ**: スケジュール判定ロジックを純粋関数として分離し、プロパティベーステストを適用可能にする
- **既存PoCの活用**: `src/nextdns-client.ts`のNextDnsClientクラスをリトライ機能付きに拡張する
- **IaC**: AWS CDK（TypeScript）でインフラを定義し、cdk-nagによるセキュリティチェックを組み込む

### EventBridge Scheduler実行間隔の決定

**5分間隔（`rate(5 minutes)`）** を採用する。

理由:
- 時間帯制御の精度として5分は十分（ブロック開始/解除の数分の遅延は許容範囲）
- Lambda無料枠内（月100万リクエスト）に余裕で収まる（1日288回 × 30日 = 8,640回/月）
- 状態が変わらない場合はAPIスキップするため、実APIコールは1日数回のみ
- NextDNS APIへの負荷も最小限に抑えられる

## Architecture

### システム構成図

```mermaid
graph TB
    subgraph "リポジトリ"
        SC[schedule-config.json]
    end

    subgraph "AWS Cloud"
        EB[EventBridge Scheduler<br/>rate: 5分]
        LM[Lambda関数<br/>Node.js 22 / TypeScript]
        SM[Secrets Manager<br/>NextDNS API Key]
        CW[CloudWatch Logs]
    end

    subgraph "External"
        API[NextDNS API<br/>api.nextdns.io]
    end

    SC -->|バンドル| LM
    EB -->|5分間隔トリガー| LM
    LM -->|APIキー取得| SM
    LM -->|PATCH /denylist/:domain| API
    LM -->|ログ出力| CW
```

### ディレクトリ構成

```
nextdns-parental-controls/
├── src/
│   ├── handler.ts              # Lambda ハンドラー（エントリーポイント）
│   ├── scheduler.ts            # スケジューラーメインロジック
│   ├── schedule-evaluator.ts   # スケジュール判定ロジック（純粋関数）
│   ├── config-validator.ts     # 設定バリデーション
│   ├── nextdns-client.ts       # NextDNS APIクライアント（リトライ付き）
│   ├── secrets.ts              # Secrets Manager連携
│   ├── logger.ts               # 構造化ログ
│   └── types.ts                # 型定義
├── config/
│   └── schedule-config.json    # スケジュール設定ファイル
├── infra/
│   ├── app.ts                  # CDKアプリケーションエントリー
│   ├── stack.ts                # CDKスタック定義
│   └── parameters.ts           # CDKパラメータ（サービス名・環境名）
├── test/
│   ├── unit/
│   │   ├── schedule-evaluator.test.ts
│   │   ├── config-validator.test.ts
│   │   ├── scheduler.test.ts
│   │   └── nextdns-client.test.ts
│   ├── property/
│   │   ├── schedule-evaluator.prop.test.ts
│   │   └── config-validator.prop.test.ts
│   └── infra/
│       └── stack.snapshot.test.ts
└── config/
    └── schedule-config.json
```

## Components and Interfaces

### コンポーネント図

```mermaid
graph LR
    subgraph "Lambda Handler"
        H[handler.ts]
    end

    subgraph "Core Logic"
        S[scheduler.ts]
        E[schedule-evaluator.ts]
        V[config-validator.ts]
    end

    subgraph "Infrastructure"
        NC[nextdns-client.ts]
        SEC[secrets.ts]
        L[logger.ts]
    end

    H --> S
    S --> E
    S --> V
    S --> NC
    S --> SEC
    S --> L
    NC --> L
```

### handler.ts - Lambdaエントリーポイント

```typescript
/**
 * Lambda関数のエントリーポイント。
 * EventBridge Schedulerから呼び出され、Schedulerを実行する。
 */
export const handler = async (): Promise<void> => {
  // 1. Secrets ManagerからAPIキー取得
  // 2. 設定ファイル読み込み + バリデーション
  // 3. Scheduler実行
};
```

### schedule-evaluator.ts - スケジュール判定（純粋関数）

```typescript
export interface TimeWindow {
  startTime: string; // "HH:mm"
  endTime: string;   // "HH:mm"
}

export interface DomainSchedule {
  domain: string;
  windows: TimeWindow[];
}

export interface EvaluationResult {
  domain: string;
  expectedActive: boolean;
}

/**
 * 現在時刻とスケジュール設定から、各ドメインの期待されるactive状態を判定する。
 * 純粋関数として実装し、テスタビリティを確保する。
 *
 * @param currentTime - 判定対象の時刻（Asia/Tokyo）
 * @param schedules - ドメインごとのスケジュール設定
 * @returns 各ドメインの期待されるactive状態
 */
export function evaluateSchedules(
  currentTime: Date,
  schedules: DomainSchedule[]
): EvaluationResult[];

/**
 * 指定時刻がTime_Window内かどうかを判定する。
 * 日をまたぐWindow（例: 22:00〜06:00）にも対応する。
 *
 * @param currentTime - "HH:mm" 形式の現在時刻
 * @param window - 判定対象のTime_Window
 * @returns Window内ならtrue、外ならfalse
 */
export function isWithinTimeWindow(
  currentTime: string,
  window: TimeWindow
): boolean;
```

### config-validator.ts - 設定バリデーション

```typescript
export interface ScheduleConfig {
  profileId: string;
  schedules: DomainSchedule[];
}

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

/**
 * Schedule_Configのバリデーションを実行する。
 * - profileIdの存在確認
 * - 各ドメインの形式チェック
 * - 時刻形式（HH:mm）のバリデーション
 * - Time_Windowの論理チェック
 */
export function validateConfig(config: unknown): ValidationResult;
```

### scheduler.ts - メインオーケストレーション

```typescript
export interface SchedulerDependencies {
  nextDnsClient: NextDnsClient;
  logger: Logger;
}

/**
 * スケジューラーのメインロジック。
 * 1. スケジュール判定
 * 2. 現在状態の取得
 * 3. 差分検出
 * 4. API呼び出し（必要な場合のみ）
 */
export async function executeScheduler(
  config: ScheduleConfig,
  dependencies: SchedulerDependencies
): Promise<ExecutionResult>;
```

### nextdns-client.ts - リトライ付きAPIクライアント

既存の`NextDnsClient`を拡張し、以下を追加する:

```typescript
export interface RetryConfig {
  maxRetries: number;        // デフォルト: 3
  baseDelayMs: number;       // デフォルト: 1000
  maxDelayMs: number;        // デフォルト: 10000
}

export class NextDnsClient {
  // 既存メソッドに加え、リトライロジックを内包
  // - ネットワークエラー: リトライ
  // - 5xx: リトライ
  // - 401: 即時中断（AuthenticationError throw）
  // - 404: DomainNotFoundError throw（呼び出し元で処理継続）
}
```

### secrets.ts - Secrets Manager連携

```typescript
/**
 * AWS Secrets ManagerからNextDNS APIキーを取得する。
 * Lambda実行環境ではコールドスタート時に1回だけ取得し、以降はキャッシュする。
 */
export async function getApiKey(secretId: string): Promise<string>;
```

### logger.ts - 構造化ログ

```typescript
export interface Logger {
  info(message: string, context?: Record<string, unknown>): void;
  warn(message: string, context?: Record<string, unknown>): void;
  error(message: string, context?: Record<string, unknown>): void;
}

/**
 * CloudWatch Logs向けの構造化ログ出力。
 * JSON形式で出力し、CloudWatch Logs Insightsでのクエリを容易にする。
 * APIキー等のシークレットはマスキングする。
 */
export function createLogger(): Logger;
```

## Data Models

### schedule-config.json（設定ファイル）

```json
{
  "profileId": "xxxxxx",
  "schedules": [
    {
      "domain": "example.com",
      "windows": [
        {
          "startTime": "08:00",
          "endTime": "18:00"
        }
      ]
    },
    {
      "domain": "game-site.example.net",
      "windows": [
        {
          "startTime": "22:00",
          "endTime": "06:00"
        }
      ]
    }
  ]
}
```

### 型定義（types.ts）

```typescript
/** スケジュール設定ファイルのルート型 */
export interface ScheduleConfig {
  profileId: string;
  schedules: DomainSchedule[];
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
```

### AWS リソース命名規則

命名規則: `{サービス名}-{環境名}-{AWSリソース種類}-{用途}-{連番}`

| リソース | 命名例 |
|---------|-------|
| Lambda関数 | `nextdns-pc-dev-lambda-scheduler` |
| EventBridge Scheduler | `nextdns-pc-dev-scheduler-denylist` |
| IAM Role (Lambda) | `nextdns-pc-dev-role-scheduler` |
| IAM Role (Scheduler) | `nextdns-pc-dev-role-eventbridge` |
| Secrets Manager Secret | `nextdns-pc-dev-secret-apikey` |
| CloudWatch Log Group | `nextdns-pc-dev-logs-scheduler` |

※ `nextdns-pc` はサービス名の略称。環境名は `dev`/`stg`/`prod` を使用。

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system—essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: スケジュール判定の相互排他性

*For any* 有効なTime_Windowと任意の時刻（HH:mm形式）について、`isWithinTimeWindow`関数はTime_Window内ならtrueを、Window外ならfalseを返す。この性質は日をまたぐWindow（startTime > endTime、例: 22:00〜06:00）でも成り立つ。

**Validates: Requirements 2.2, 2.3, 2.4, 8.7**

### Property 2: 設定バリデーションの完全性

*For any* 入力データについて、`validateConfig`関数は有効なScheduleConfig構造（正しいHH:mm形式の時刻、非空のdomain、有効なprofileId）を持つデータに対してはvalid=trueを返し、それ以外のデータに対してはvalid=falseと具体的なエラーメッセージを返す。

**Validates: Requirements 1.2, 1.4, 1.5, 1.6**

### Property 3: 判定結果のラウンドトリップ

*For any* 有効なScheduleConfigと任意の時刻について、`evaluateSchedules`の結果をJSON.stringifyでシリアライズし、JSON.parseでデシリアライズした場合、元の結果と同一のEvaluationResult配列が得られる。

**Validates: Requirements 8.6**

### Property 4: 状態一致時のAPIスキップ

*For any* ドメインリストとその現在のactive状態について、期待されるactive状態と現在の状態が一致するドメインに対してはAPI呼び出しが発生せず、一致しないドメインに対してのみAPI呼び出しが発生する。

**Validates: Requirements 3.2**

### Property 5: 部分エラー時の処理継続

*For any* N個（N≥2）のドメインリストについて、k番目（1≤k<N）のドメイン処理でエラー（リトライ上限到達または404）が発生しても、k+1番目以降のドメインは正常に処理される。ただし401（認証エラー）の場合は即時中断する。

**Validates: Requirements 4.3, 4.5**

## Error Handling

### エラー分類と対応方針

| エラー種別 | HTTPステータス | リトライ | 後続処理 |
|-----------|--------------|---------|---------|
| ネットワークエラー | - | ○（最大3回） | 次のドメインへ |
| サーバーエラー | 5xx | ○（最大3回） | 次のドメインへ |
| 認証エラー | 401 | × | 即時中断 |
| ドメイン未存在 | 404 | × | 次のドメインへ |
| レートリミット | 429 | ○（Retry-After参照） | 次のドメインへ |
| 設定不正 | - | × | 即時中断 |

### リトライ戦略

エクスポネンシャルバックオフを採用する:

```
delay = min(baseDelay * 2^attempt, maxDelay) + jitter
```

- `baseDelay`: 1000ms
- `maxDelay`: 10000ms
- `maxRetries`: 3
- `jitter`: 0〜500msのランダム値

### エラー時のログ出力

```json
{
  "level": "error",
  "message": "API call failed after retries",
  "domain": "example.com",
  "errorType": "server_error",
  "statusCode": 503,
  "retryCount": 3,
  "timestamp": "2025-01-15T10:30:00+09:00"
}
```

### 設定バリデーションエラー

設定ファイルの不正は即時中断とし、具体的なエラーメッセージをログに出力する:

```json
{
  "level": "error",
  "message": "Configuration validation failed",
  "errors": [
    "schedules[0].windows[0].startTime: Invalid time format 'abc'. Expected HH:mm",
    "schedules[1].domain: Domain cannot be empty"
  ]
}
```

## Testing Strategy

### テスト構成

| テスト種別 | ツール | 対象 | 実行方法 |
|-----------|-------|------|---------|
| ユニットテスト | Vitest | ビジネスロジック全般 | `vitest --run` |
| プロパティベーステスト | fast-check + Vitest | スケジュール判定、設定バリデーション | `vitest --run` |
| CDKスナップショット | Vitest | インフラ構成 | `vitest --run` |
| cdk-nag | cdk-nag | セキュリティ・コンプライアンス | `cdk synth` 時に自動実行 |
| ローカルテスト | SAM CLI | Lambda全体 | `sam local invoke` |

### プロパティベーステスト

**ライブラリ**: `fast-check`
**最小実行回数**: 100回（`numRuns: 100`）

各プロパティテストは設計書のCorrectnessプロパティに対応する:

```typescript
// タグ形式: Feature: scheduled-denylist-control, Property {N}: {title}
```

**Property 1: スケジュール判定の相互排他性**
- ジェネレーター: 有効なTimeWindow（通常/日またぎ）× 任意の時刻（HH:mm）
- アサーション: Window内ならtrue、外ならfalse

**Property 2: 設定バリデーションの完全性**
- ジェネレーター: 有効な設定 / 不正な設定（型不一致、形式不正、欠損フィールド）
- アサーション: 有効→valid=true、不正→valid=false + エラーメッセージ非空

**Property 3: 判定結果のラウンドトリップ**
- ジェネレーター: 有効なScheduleConfig × 任意の時刻
- アサーション: JSON.parse(JSON.stringify(result)) === result

**Property 4: 状態一致時のAPIスキップ**
- ジェネレーター: ドメインリスト × 各ドメインの現在/期待active状態
- アサーション: 一致するドメインへのAPI呼び出し回数が0

**Property 5: 部分エラー時の処理継続**
- ジェネレーター: N個のドメインリスト × エラー発生位置
- アサーション: エラー発生位置以降のドメインも処理される

### ユニットテスト

ユニットテストはプロパティテストでカバーしきれない具体的なシナリオを補完する:

- **schedule-evaluator**: 境界値（00:00, 23:59）、日またぎの具体例
- **config-validator**: 各エラーパターンの具体的なメッセージ確認
- **nextdns-client**: リトライ動作、各エラーコード別の振る舞い
- **scheduler**: オーケストレーション全体の統合動作（モック使用）
- **secrets**: Secrets Managerキャッシュ動作

### CDKスナップショットテスト

```typescript
import { Template } from 'aws-cdk-lib/assertions';

// スナップショットにより以下を検出:
// - Lambda関数のランタイム/メモリ変更
// - IAMポリシーの変更
// - EventBridge Schedulerの設定変更
// - cdk-nagルール違反
```
