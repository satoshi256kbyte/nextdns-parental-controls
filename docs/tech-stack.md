# 技術スタック

## 概要

NextDNS Parental Controls プロジェクトで採用する技術スタックの一覧と選定理由を整理する。

## 言語・ランタイム

| 項目 | 選定 | バージョン |
| --- | --- | --- |
| 言語 | TypeScript | 5.x |
| ランタイム | Node.js | 22（Lambda最新対応） |
| モジュール方式 | ESModules | ES2022ターゲット |

### 選定理由

**TypeScript を選定した理由:**

- 型安全性により、APIレスポンスの構造やドメインモデルをコンパイル時に検証できる
- Node.js エコシステムの豊富なライブラリを活用可能
- `strict` モードにより、null/undefined の扱いを厳格に管理できる

**Node.js 22 を選定した理由:**

- AWS Lambda がサポートする最新のLTSランタイム
- `fetch` APIが標準搭載されており、HTTPクライアントの外部依存が不要
- `tsx` を使用することでトランスパイルなしに直接 `.ts` ファイルを実行可能

## インフラ・スケジュール実行基盤

### 採用: AWS Lambda + EventBridge Scheduler（cron式）

設定ファイルの `startTime` / `endTime` に対応するcron式でSchedulerを作成し、指定時刻にLambdaを起動する。

- `startTime` → `{"action": "enable"}` で全ドメインをブロックON
- `endTime` → `{"action": "disable"}` で全ドメインをブロックOFF

**選定理由:**

1. **コスト効率**: 1日2回（window数分）の実行で無料枠内に収まる
2. **正確性**: cron式による時刻指定実行のため、無駄なポーリングが発生しない
3. **運用負荷の低さ**: サーバーレスのためインフラ管理が不要
4. **可観測性**: CloudWatch Logsとの統合で実行ログの確認が容易
5. **IaCとの相性**: AWS CDK を使用してインフラをコードで管理できる
6. **タイムゾーン対応**: EventBridge Scheduler は `Asia/Tokyo` を直接指定可能

### IaC: AWS CDK + AWS SAM CLI 連携

- インフラ定義は **AWS CDK（TypeScript）** を使用する
- Lambda関数のローカルテストには **AWS SAM CLI** を使用する
- CDKとSAMの公式連携機能を利用:
  1. `cdk synth` でCloudFormationテンプレートを合成
  2. `sam local invoke` でCDKのLambda関数をローカル実行
- **cdk-nag** を導入し、セキュリティ・コンプライアンスのベストプラクティスを自動チェックする
- デプロイは手動（`npm run deploy`）で行う

## 依存ライブラリ・ツール

### アプリケーション依存

| パッケージ | 種別 | 用途 |
| --- | --- | --- |
| Node.js標準 `fetch` | 組み込み | HTTP通信（外部依存なし） |
| `@aws-sdk/client-secrets-manager` | 本番依存 | シークレット管理（APIキー・プロファイルID取得） |

### 開発依存

| パッケージ | 種別 | 用途 |
| --- | --- | --- |
| `typescript` | 開発依存 | TypeScript 5.x コンパイラ・型チェック |
| `tsx` | 開発依存 | TypeScript の直接実行（開発時・CDK実行） |
| `@types/node` | 開発依存 | Node.js の型定義 |
| `aws-cdk-lib` | 開発依存 | AWS CDK によるインフラ定義 |
| `constructs` | 開発依存 | CDK コンストラクトライブラリ |
| `cdk-nag` | 開発依存 | CDKセキュリティ・コンプライアンスチェック |
| `husky` | 開発依存 | Git フック管理（pre-commit） |

### コード品質

| パッケージ | 用途 |
| --- | --- |
| `eslint` | 静的解析・コード品質チェック |
| `prettier` | コードフォーマッター |
| `git-secrets` | クレデンシャル漏洩チェック（pre-commitフックで実行） |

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
| ユニットテスト | Vitest | ビジネスロジック、APIクライアント（モック） |
| プロパティベーステスト | fast-check + Vitest | スケジュール判定ロジックの正当性検証 |
| CDKスナップショット | Vitest | インフラ構成の意図しない変更検出 |
| CDK synth | cdk-nag | セキュリティ・コンプライアンスチェック |

## デプロイ方針

- **手動デプロイのみ**（`npm run deploy`）
- CI/CDパイプラインは構築しない
- デプロイ前に `npm run synth` でdry-runチェックを行う
- Lambda のローカルテストは `sam local invoke` で行う（CDK synth → SAM連携）

## 開発ツール

### コード品質チェック

| ツール | 用途 |
| --- | --- |
| ESLint | 静的解析・コード品質チェック |
| Prettier | コードフォーマット統一 |
| git-secrets + husky | クレデンシャル漏洩チェック（pre-commitフック） |
| cdk-nag | CDKセキュリティチェック |
| Vitest + fast-check | ユニットテスト・プロパティベーステスト |
| TypeScript strict mode | 型安全性の担保 |

### クレデンシャル漏洩チェック

**git-secrets** を採用し、huskyのpre-commitフックでコミット時にシークレット混入をブロックする。

**選定理由:**

- AWSクレデンシャルパターンのビルトインサポート（`git secrets --register-aws`）
- カスタムパターンの追加が容易（NextDNS APIキー用に40文字hexパターンを追加）
- `npm install` 時にhuskyが自動セットアップされ、フック管理がリポジトリにコミットされる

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
