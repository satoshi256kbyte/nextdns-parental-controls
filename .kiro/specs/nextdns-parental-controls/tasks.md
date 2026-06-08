# Implementation Plan: NextDNS Parental Controls PoC

## Overview

NextDNS APIを使用して拒否リストのactive状態を切り替えられることを検証するPoCの実装計画。TypeScript + Node.js環境でAPIクライアントとPoCスクリプトを実装し、手動実行で検証した結果をドキュメントにまとめる。

## Tasks

- [x] 1. プロジェクト初期セットアップ
  - [x] 1.1 package.jsonとTypeScript設定を作成
    - `package.json`を作成（name, scripts, dependencies）
    - `tsconfig.json`を作成（strict mode, ESM設定）
    - 依存パッケージ: `typescript`, `tsx`, `dotenv`
    - scriptsに `"poc": "tsx scripts/poc.ts"` を追加
    - _Requirements: 1.1, 1.2_
  - [x] 1.2 環境変数テンプレートを作成
    - `.env.example`に`NEXTDNS_API_KEY`, `NEXTDNS_PROFILE_ID`, `TARGET_DOMAIN`を定義
    - `.gitignore`に`.env`を追加
    - _Requirements: 1.1_

- [x] 2. NextDNS APIクライアントの実装
  - [x] 2.1 `src/nextdns-client.ts`を実装
    - `NextDnsClientConfig`, `DenylistEntry`インターフェースを定義
    - `NextDnsClient`クラスを実装
    - `getDenylist()`: GET /profiles/:profile/denylist
    - `updateDenylistEntry(domain, active)`: PATCH /profiles/:profile/denylist/:domain
    - Node.js標準の`fetch`を使用（外部HTTP依存なし）
    - エラーハンドリング: 401, 404, ネットワークエラー等を適切なメッセージで処理
    - _Requirements: 1.1, 1.2, 2.1, 2.2, 2.3_

- [x] 3. PoCスクリプトの実装
  - [x] 3.1 `scripts/poc.ts`を実装
    - 環境変数のバリデーション（未設定時はエラーメッセージ表示して終了）
    - 検証フロー: 拒否リスト取得 → active=false → 確認 → active=true → 確認
    - 各ステップの結果をコンソールに出力
    - エラー発生時は適切なメッセージを表示して終了
    - _Requirements: 1.1, 1.2, 2.1, 2.2, 2.3_

- [x] 4. チェックポイント - 手動実行して検証
  - `.env`ファイルを作成し実際のAPIキーを設定
  - `npm run poc`を実行して動作確認
  - Ensure all steps pass, ask the user if questions arise.

- [x] 5. ドキュメント作成
  - [x] 5.1 `docs/poc-report.md`にPoC検証レポートを作成
    - 検証手順、APIリクエスト・レスポンスの例
    - 成功・失敗の判定結果
    - 制約事項と本開発へ進む際の推奨事項
    - _Requirements: 3.1, 3.2, 3.3_
  - [x] 5.2 `docs/product-overview.md`にプロダクト概要を作成
    - システムの目的、解決する課題、主要機能
    - アーキテクチャ概要と構成図
    - 今後の開発ロードマップの概要
    - _Requirements: 4.1, 4.2, 4.3, 4.4_
  - [x] 5.3 `docs/tech-stack.md`に技術スタックドキュメントを作成
    - 採用する言語・ランタイムとその選定理由
    - インフラ・スケジュール実行基盤の候補と選定理由
    - 依存ライブラリ・ツールの一覧
    - _Requirements: 5.1, 5.2, 5.3, 5.4_

- [x] 6. 最終チェックポイント
  - すべてのドキュメントが作成されていることを確認
  - Ensure all steps pass, ask the user if questions arise.

## Notes

- PoCスコープのため自動テストは作成しない
- 検証は手動実行（`npm run poc`）で行う
- 実行にはNextDNSアカウントと有効なAPIキーが必要
- ドキュメントはPoC検証結果を踏まえて作成する

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "2.1"] },
    { "id": 2, "tasks": ["3.1"] },
    { "id": 3, "tasks": ["5.1", "5.2", "5.3"] }
  ]
}
```
