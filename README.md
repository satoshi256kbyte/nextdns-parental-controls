# NextDNS Parental Controls

NextDNSの拒否リスト（Denylist）をスケジュールに基づいて自動制御するシステム。
EventBridge Scheduler（5分間隔）でLambdaを起動し、設定した時間帯に拒否リストのドメインを一括でON/OFFする。

## セットアップ

### 前提条件

- Node.js 22 以上
- AWS CLI が設定済み（`aws configure`）
- AWS CDK CLI（`npm install -g aws-cdk`）
- git-secrets（`brew install git-secrets`）
- 対象AWSアカウントで CDK Bootstrap 済み（`cdk bootstrap`）
- NextDNS アカウントと有効なAPIキー

### インストール

```bash
# 依存パッケージのインストール（husky pre-commitフックも自動セットアップ）
npm install

# git-secretsのパターン登録（シークレット漏洩防止）
git secrets --register-aws
git secrets --add '[0-9a-f]{40}'
```

## デプロイ

### 1. Secrets Manager にクレデンシャルを登録

```bash
aws secretsmanager create-secret \
  --name nextdns-pc-dev-secret-apikey \
  --secret-string '{"apiKey": "あなたのNextDNS_APIキー", "profileId": "あなたのプロファイルID"}'
```

更新する場合:

```bash
aws secretsmanager put-secret-value \
  --secret-id nextdns-pc-dev-secret-apikey \
  --secret-string '{"apiKey": "正しいAPIキー", "profileId": "正しいプロファイルID"}'
```

### 2. スケジュール設定

`config/schedule-config.json` を編集し、ブロック時間帯を設定:

```json
{
  "windows": [
    { "startTime": "22:00", "endTime": "06:00" }
  ]
}
```

- NextDNS拒否リストの全ドメインに対してこの時間帯が共通で適用される
- 複数の時間帯を指定可能（いずれかの時間帯内ならブロックON）
- 時間帯は Asia/Tokyo 固定
- 日またぎ（例: `22:00`〜`06:00`）対応

### 3. デプロイ実行

```bash
# dry-runチェック（推奨）
npm run synth

# デプロイ
npm run deploy
```

### 4. 動作確認

```bash
aws lambda invoke \
  --function-name nextdns-pc-dev-lambda-scheduler \
  --payload '{}' \
  /dev/stdout
```

CloudWatch Logs（`/nextdns-pc-dev-logs-scheduler`）で実行ログを確認できる。

### スケジュール変更時

`config/schedule-config.json` を編集後:

```bash
npm run deploy
```

### スタック削除

```bash
npx cdk destroy --app "npx tsx infra/app.ts"
```

> Secrets Manager のシークレットはスタック外で作成しているため `cdk destroy` では削除されない。

## リソース構成

| リソース | 名前 |
| --- | --- |
| Lambda関数 | `nextdns-pc-dev-lambda-scheduler` |
| EventBridge Rule | `nextdns-pc-dev-scheduler-denylist`（5分間隔） |
| IAM Role | `nextdns-pc-dev-role-scheduler` |
| Secrets Manager | `nextdns-pc-dev-secret-apikey` |
| CloudWatch Logs | `/nextdns-pc-dev-logs-scheduler`（14日保持） |

## 開発

```bash
npm test              # テスト実行
npm run test:watch    # テスト（watchモード）
npm run synth         # CDK synth（dry-run）
npm run lint          # ESLint
npm run format        # Prettier
```

### pre-commit フック

husky + git-secrets により、コミット時にシークレットの混入を自動検出する。
`npm install` で自動セットアップされる。

## PoCスクリプト

APIの疎通確認用:

```bash
cp .env.example .env
# .env を編集（NEXTDNS_API_KEY, NEXTDNS_PROFILE_ID, TARGET_DOMAIN）
npm run poc
```

## ドキュメント

- [PoC検証レポート](docs/poc-report.md)
- [プロダクト概要](docs/product-overview.md)
- [技術スタック](docs/tech-stack.md)
