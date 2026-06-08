# Implementation Plan: Scheduled Denylist Control

## Overview

NextDNS拒否リストのactive状態をスケジュールに基づいて自動制御するシステムを実装する。設計書のコンポーネント構成に従い、型定義→純粋ロジック→インフラ連携→オーケストレーション→CDKスタックの順で段階的に構築する。

## Tasks

- [x] 1. プロジェクト基盤セットアップ
  - [x] 1.1 依存パッケージの追加とプロジェクト設定の更新
    - `package.json` に本番依存（`@aws-sdk/client-secrets-manager`）と開発依存（`vitest`, `fast-check`, `aws-cdk-lib`, `constructs`, `cdk-nag`, `eslint`, `prettier`）を追加
    - `tsconfig.json` の `include` に `infra/**/*.ts`, `test/**/*.ts` を追加
    - Vitest設定ファイル（`vitest.config.ts`）を作成
    - _Requirements: 8.1, 8.2, 8.4, 8.5_

  - [x] 1.2 型定義ファイルの作成（`src/types.ts`）
    - `ScheduleConfig`, `DomainSchedule`, `TimeWindow`, `EvaluationResult`, `DomainProcessResult`, `ExecutionResult`, `RetryConfig`, `ApiErrorType` の各型を定義
    - _Requirements: 1.2, 1.4_

  - [x] 1.3 スケジュール設定ファイルの作成（`config/schedule-config.json`）
    - 設計書のデータモデルに従いサンプル設定を作成
    - _Requirements: 1.1, 1.2, 1.3_

- [x] 2. スケジュール判定ロジック（純粋関数）
  - [x] 2.1 `src/schedule-evaluator.ts` の実装
    - `isWithinTimeWindow` 関数: 指定時刻がTimeWindow内かを判定（日またぎ対応）
    - `evaluateSchedules` 関数: 現在時刻とスケジュール設定から各ドメインの期待active状態を判定
    - Asia/Tokyoタイムゾーン固定で時刻を扱う
    - _Requirements: 2.1, 2.2, 2.3, 2.4_

  - [x] 2.2 プロパティテスト: スケジュール判定の相互排他性（`test/property/schedule-evaluator.prop.test.ts`）
    - **Property 1: スケジュール判定の相互排他性**
    - ジェネレーター: 有効なTimeWindow（通常/日またぎ）× 任意の時刻（HH:mm）
    - アサーション: Window内ならtrue、外ならfalse
    - **Validates: Requirements 2.2, 2.3, 2.4, 8.7**

  - [x] 2.3 プロパティテスト: 判定結果のラウンドトリップ（`test/property/schedule-evaluator.prop.test.ts`）
    - **Property 3: 判定結果のラウンドトリップ**
    - ジェネレーター: 有効なScheduleConfig × 任意の時刻
    - アサーション: JSON.parse(JSON.stringify(result)) が元の結果と同一
    - **Validates: Requirements 8.6**

  - [x] 2.4 ユニットテスト: スケジュール判定（`test/unit/schedule-evaluator.test.ts`）
    - 境界値テスト: 00:00, 23:59, Time_Window開始/終了時刻ちょうど
    - 日またぎの具体例: 22:00〜06:00で00:00はtrue、07:00はfalse
    - 複数ドメイン・複数Windowの判定
    - _Requirements: 2.1, 2.2, 2.3, 2.4_

- [x] 3. 設定バリデーション
  - [x] 3.1 `src/config-validator.ts` の実装
    - `validateConfig` 関数: Schedule_Configの構造・値チェック
    - profileIdの存在・非空チェック
    - domain形式チェック（非空）
    - 時刻形式チェック（HH:mm、00:00〜23:59）
    - ValidationResult（valid, errors[]）を返却
    - _Requirements: 1.5, 1.6_

  - [x] 3.2 プロパティテスト: 設定バリデーションの完全性（`test/property/config-validator.prop.test.ts`）
    - **Property 2: 設定バリデーションの完全性**
    - ジェネレーター: 有効な設定 / 不正な設定（型不一致、形式不正、欠損フィールド）
    - アサーション: 有効→valid=true、不正→valid=false + エラーメッセージ非空
    - **Validates: Requirements 1.2, 1.4, 1.5, 1.6**

  - [x] 3.3 ユニットテスト: 設定バリデーション（`test/unit/config-validator.test.ts`）
    - 有効な設定でvalid=true
    - 各エラーパターンの具体的なエラーメッセージ確認（profileId欠損、不正時刻形式、空ドメイン等）
    - _Requirements: 1.5, 1.6_

- [x] 4. Checkpoint - 純粋ロジックの検証
  - Ensure all tests pass, ask the user if questions arise.

- [x] 5. インフラ連携モジュール
  - [x] 5.1 構造化ログの実装（`src/logger.ts`）
    - `Logger`インターフェース（info, warn, error）の実装
    - JSON形式でCloudWatch Logs Insights対応の構造化出力
    - APIキー等シークレットのマスキング処理
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 5.2_

  - [x] 5.2 Secrets Manager連携の実装（`src/secrets.ts`）
    - `getApiKey` 関数: Secrets ManagerからAPIキーを取得
    - コールドスタート時のキャッシュ機構（モジュールスコープ変数）
    - _Requirements: 5.1, 5.2_

  - [x] 5.3 NextDNS APIクライアントのリトライ拡張（`src/nextdns-client.ts`）
    - 既存NextDnsClientにRetryConfig対応を追加
    - エクスポネンシャルバックオフ + jitter実装
    - ネットワークエラー・5xx: リトライ
    - 401: 即時中断（AuthenticationError）
    - 404: DomainNotFoundError（処理継続）
    - 429: Retry-After参照でリトライ
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 3.1, 3.3_

  - [x] 5.4 ユニットテスト: NextDNSクライアント（`test/unit/nextdns-client.test.ts`）
    - リトライ動作のモックテスト（3回リトライ後の失敗）
    - 各エラーコード別の振る舞い（401即時中断、404継続、5xxリトライ）
    - エクスポネンシャルバックオフの遅延確認
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5_

- [x] 6. スケジューラーオーケストレーション
  - [x] 6.1 `src/scheduler.ts` の実装
    - `executeScheduler` 関数: メインオーケストレーション
    - スケジュール判定→現在状態取得→差分検出→API呼び出し（必要時のみ）
    - 部分エラー時の処理継続（401以外）
    - ExecutionResult構築（updated/skipped/errors集計）
    - _Requirements: 2.1, 3.1, 3.2, 3.4, 4.3, 4.4, 4.5_

  - [x] 6.2 プロパティテスト: 状態一致時のAPIスキップ（`test/unit/scheduler.test.ts`）
    - **Property 4: 状態一致時のAPIスキップ**
    - ジェネレーター: ドメインリスト × 各ドメインの現在/期待active状態
    - アサーション: 一致するドメインへのAPI呼び出し回数が0
    - **Validates: Requirements 3.2**

  - [x] 6.3 プロパティテスト: 部分エラー時の処理継続（`test/unit/scheduler.test.ts`）
    - **Property 5: 部分エラー時の処理継続**
    - ジェネレーター: N個のドメインリスト × エラー発生位置
    - アサーション: エラー発生位置以降のドメインも処理される（401除く）
    - **Validates: Requirements 4.3, 4.5**

  - [x] 6.4 ユニットテスト: スケジューラー（`test/unit/scheduler.test.ts`）
    - オーケストレーション全体のモックテスト
    - 状態一致時のスキップ動作
    - 認証エラー時の即時中断
    - 実行結果の集計（updated/skipped/errors）
    - _Requirements: 3.2, 4.3, 4.4, 7.1, 7.2, 7.3_

- [x] 7. Lambdaハンドラー
  - [x] 7.1 `src/handler.ts` の実装
    - Lambda関数エントリーポイント
    - Secrets ManagerからAPIキー取得
    - schedule-config.json読み込み + バリデーション
    - Scheduler実行 + 結果ログ出力
    - _Requirements: 1.5, 1.6, 5.1, 7.1_

- [x] 8. Checkpoint - アプリケーションロジックの検証
  - Ensure all tests pass, ask the user if questions arise.

- [x] 9. CDKインフラストラクチャ
  - [x] 9.1 CDKパラメータ定義（`infra/parameters.ts`）
    - サービス名（`nextdns-pc`）、環境名（`dev`）の定義
    - リソース命名ヘルパー関数
    - _Requirements: 6.1_

  - [x] 9.2 CDKスタック定義（`infra/stack.ts`）
    - Lambda関数定義（Node.js 22ランタイム、バンドル設定）
    - EventBridge Scheduler定義（rate(5 minutes)）
    - Secrets Manager参照
    - IAMロール（最小権限: Secrets Manager読み取り、CloudWatch Logs書き込み）
    - CloudWatch Log Group（保持期間設定）
    - cdk-nag統合（AwsSolutionsChecks）
    - 命名規則: `{サービス名}-{環境名}-{AWSリソース種類}-{用途}`
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5_

  - [x] 9.3 CDKアプリケーションエントリー（`infra/app.ts`）
    - CDK Appインスタンス生成とスタック登録
    - _Requirements: 6.1_

  - [x] 9.4 CDKスナップショットテスト（`test/infra/stack.snapshot.test.ts`）
    - Template.fromStackによるスナップショットテスト
    - Lambda関数のランタイム/メモリ、IAMポリシー、EventBridge設定の変更検出
    - _Requirements: 6.4, 8.8_

- [x] 10. Final checkpoint - 全テスト実行と最終確認
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP
- Each task references specific requirements for traceability
- Checkpoints ensure incremental validation
- Property tests validate universal correctness properties defined in the design document
- Unit tests validate specific examples and edge cases
- `src/nextdns-client.ts` は既存PoCコードを拡張する形で実装する（新規作成ではない）
- CDKスタックのセキュリティチェックは `cdk synth` 時にcdk-nagが自動実行される
- ローカルテストは `sam local invoke` で実施（タスク外・手動操作）

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2", "1.3"] },
    { "id": 1, "tasks": ["2.1", "3.1", "5.1"] },
    { "id": 2, "tasks": ["2.2", "2.3", "2.4", "3.2", "3.3", "5.2", "5.3"] },
    { "id": 3, "tasks": ["5.4", "6.1"] },
    { "id": 4, "tasks": ["6.2", "6.3", "6.4", "7.1"] },
    { "id": 5, "tasks": ["9.1"] },
    { "id": 6, "tasks": ["9.2", "9.3"] },
    { "id": 7, "tasks": ["9.4"] }
  ]
}
```
