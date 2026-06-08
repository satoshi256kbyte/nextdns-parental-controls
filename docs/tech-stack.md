# 技術スタック

## 概要

NextDNS Parental Controls プロジェクトで採用する技術スタックの一覧と選定理由を整理する。

## 言語・ランタイム

| 項目 | 選定 | バージョン |
| --- | --- | --- |
| 言語 | TypeScript | 6.x |
| ランタイム | Node.js | 22（Lambda最新対応） |
| モジュール方式 | ESModules | ES2022ターゲット |

### 選定理由

**TypeScript を選定した理由:**

- 型安全性により、APIレスポンスの構造やドメインモデルをコンパイル時に検証できる
- Node.js エコシステムの豊富なライブラリを活用可能
- `strict` モードにより、null/undefined の扱いを厳格に管理できる
- PoC段階から型定義を整備することで、本開発への移行がスムーズになる

**Node.js 22 を選定した理由:**

- AWS Lambda がサポートする最新のLTSランタイム
- `fetch` APIが標準搭載されており、HTTPクライアントの外部依存が不要
- `tsx` を使用することでトランスパイルなしに直接 `.ts` ファイルを実行可能

## インフラ・スケジュール実行基盤

### 採用: AWS Lambda + EventBridge Scheduler

本システムは時間帯に応じて NextDNS 拒否リストの ON/OFF を切り替えるため、スケジュール実行基盤が必要となる。

**AWS Lambda + EventBridge Scheduler** を採用する:

1. **コスト効率**: 1日数回の実行であれば無料枠内に収まる
2. **スケジュール精度**: 秒単位の指定が可能で、時間帯制御に適している
3. **運用負荷の低さ**: サーバーレスのためインフラ管理が不要
4. **拡張性**: 将来的にプロファイルの追加やルールの複雑化にも対応可能
5. **可観測性**: CloudWatch Logsとの統合で実行ログの確認が容易
6. **IaCとの相性**: AWS CDK を使用してインフラをコードで管理できる

### IaC: AWS CDK + AWS SAM CLI 連携

- インフラ定義は **AWS CDK（TypeScript）** を使用する
- Lambda関数のローカルテストには **AWS SAM CLI** を使用する
- CDKとSAMの公式連携機能を利用:
  1. `cdk synth` でCloudFormationテンプレートを合成
  2. `sam local invoke` / `sam local start-lambda` でCDKのLambda関数をローカル実行
  - 参考: [Locally testing AWS CDK applications with AWS SAM](https://docs.aws.amazon.com/cdk/v2/guide/testing-locally-with-sam-cli.html)
- **cdk-nag** を導入し、セキュリティ・コンプライアンスのベストプラクティスを自動チェックする
- デプロイは手動（`cdk deploy`）で行う。CI/CDパイプラインは構築しない

## 依存ライブラリ・ツール

### アプリケーション依存

| パッケージ | 種別 | 用途 |
| --- | --- | --- |
| Node.js標準 `fetch` | 組み込み | HTTP通信（外部依存なし） |
| `@aws-sdk/client-secrets-manager` | 本番依存 | シークレット管理（API Key取得） |

### 開発依存

| パッケージ | 種別 | 用途 |
| --- | --- | --- |
| `typescript` | 開発依存 | TypeScript 6.x コンパイラ・型チェック |
| `tsx` | 開発依存 | TypeScript の直接実行（開発時） |
| `@types/node` | 開発依存 | Node.js の型定義 |
| `aws-cdk-lib` | 開発依存 | AWS CDK によるインフラ定義 |
| `constructs` | 開発依存 | CDK コンストラクトライブラリ |
| `cdk-nag` | 開発依存 | CDKセキュリティ・コンプライアンスチェック |
| `aws-sam-cli` | 開発依存（CLI） | Lambda のローカル実行・テスト・デプロイ |

### コード品質

| パッケージ | 用途 |
| --- | --- |
| `eslint` | 静的解析・コード品質チェック |
| `prettier` | コードフォーマッター |
| `gitleaks` | クレデンシャル漏洩チェック（pre-commitで実行） |

### テスト

| パッケージ | 用途 |
| --- | --- |
| `vitest` | ユニットテスト |
| `fast-check` | プロパティベーステスト |

### HTTPクライアント

外部ライブラリを使用せず、Node.js 標準の `fetch` API を使用する。

**理由:**

- Node.js 18 以降で標準搭載されており追加依存が不要
- 本プロジェクトのHTTP通信はシンプルなREST APIコールのみ

## テスト戦略

| テスト種別 | ツール | 対象 |
| --- | --- | --- |
| ユニットテスト | Vitest | ビジネスロジック、スケジュール判定、APIクライアント（モック） |
| プロパティベーステスト | fast-check + Vitest | スケジュール判定ロジックの正当性検証 |
| CDKスナップショット | Vitest | インフラ構成の意図しない変更検出 |

**E2Eテスト・統合テストは不要**とする（実APIは手動検証で確認済み）。

## デプロイ方針

- **手動デプロイのみ**（`cdk deploy`）
- CI/CDパイプラインは構築しない
- デプロイ前に `cdk diff` で差分確認を行う運用とする
- Lambda のローカルテストは `sam local invoke` で行う（CDK synth → SAM連携）

## 開発ツール

### 開発環境

| ツール | 用途 |
| --- | --- |
| VS Code / Kiro | エディタ・AI開発環境 |
| Node.js 22 | ランタイム |
| npm | パッケージマネージャ |

### コード品質チェック

| ツール | 用途 |
| --- | --- |
| ESLint | 静的解析・コード品質チェック |
| Prettier | コードフォーマット統一 |
| gitleaks | クレデンシャル漏洩チェック（pre-commitフック） |
| cdk-nag | CDKセキュリティチェック |
| Vitest + fast-check | ユニットテスト・プロパティベーステスト |
| TypeScript strict mode | 型安全性の担保 |

### クレデンシャル漏洩チェック

**gitleaks** を採用し、pre-commitフックでコミット時にシークレット混入をブロックする。

**選定理由:**

- 150以上のビルトインルールでAWS、Google Cloud、GitHub PAT等を追加設定なしで検出可能
- `.gitleaks.toml` でルールをコードとして管理でき、チームで共有が容易
- Go製でクロスプラットフォーム対応、macOSでは `brew install gitleaks` で導入可能
- feature complete 宣言済み（セキュリティパッチは継続提供）で安定している

**備考:**

- 後継ツールとして [Betterleaks](https://github.com/betterleaks/betterleaks)（gitleaks作者が開発、drop-in replacement）が2026年3月に登場している
- Betterleaksはトークン効率化による誤検知削減やCELベースのバリデーション等の改善があるが、まだ新しいため本プロジェクトではgitleaksを採用する
- 将来的にBetterleaksの安定性が確認できた段階で移行を検討する

**参考:** [Git シークレット検出ツールを比較してみる（2026 年版）](https://blog.serverworks.co.jp/git-secret-detection-tools-comparison-2026)

## TypeScript 設定方針

```jsonc
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true
  }
}
```

- **target: ES2022** — 最新のJavaScript機能を活用（top-level await等）
- **module: ESNext** — ESModulesを使用し、tree-shakingに対応
- **strict: true** — 型安全性を最大限に確保
- **moduleResolution: bundler** — バンドラー互換のモジュール解決
