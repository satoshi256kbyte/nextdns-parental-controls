# プロダクト概要: NextDNS Parental Controls

## システム概要

NextDNS Parental Controlsは、NextDNSの拒否リスト（Denylist）をスケジュールに基づいて自動制御するシステムです。保護者が設定した時間帯に応じて、ドメインブロックの有効・無効を自動で切り替えることで、子どものインターネット利用を時間帯ごとに管理します。

## 解決する課題

### 現状の問題

NextDNSは強力なDNSフィルタリングサービスですが、拒否リストのカスタムドメインには**時間帯によるON/OFF制御機能がありません**。

これにより、保護者は以下の課題に直面しています：

- 勉強時間中にゲームサイトや動画サイトへのアクセスを制限したいが、手動で切り替える必要がある
- 手動切り替えは忘れやすく、一貫した管理が困難
- 特定の時間帯だけブロックを解除する（例：休憩時間）運用が煩雑

### 本システムによる解決

NextDNS APIを活用し、拒否リストの`active`状態をスケジュールに基づいて自動で切り替えます。これにより、保護者は一度スケジュールを設定すれば、手動操作なしで時間帯ごとのアクセス制御が実現できます。

## 主要機能

| 機能 | 説明 |
| --- | --- |
| スケジュールベース制御 | 設定した時刻に拒否リストの全ドメインを一括でON/OFF |
| NextDNS API連携 | NextDNS APIを通じてDenylistのactive状態を変更 |
| 全ドメイン一括制御 | 拒否リストに登録された全ドメインに同じスケジュールを適用 |
| 実行ログ | 各切り替え操作の結果をCloudWatch Logsに記録 |

## アーキテクチャ概要

### システム構成図

```mermaid
graph TB
    subgraph "保護者"
        A[スケジュール設定<br/>config/schedule-config.json]
    end

    subgraph "AWS"
        B1[EventBridge Scheduler<br/>cron: startTime → enable]
        B2[EventBridge Scheduler<br/>cron: endTime → disable]
        C[Lambda<br/>TypeScript + Node.js 22]
        SM[Secrets Manager<br/>apiKey + profileId]
        CW[CloudWatch Logs]
    end

    subgraph "NextDNS"
        D[NextDNS API<br/>api.nextdns.io]
        E[拒否リスト<br/>Denylist]
    end

    subgraph "子どものデバイス"
        F[DNS問い合わせ]
    end

    A -->|cron式生成| B1
    A -->|cron式生成| B2
    B1 -->|action: enable| C
    B2 -->|action: disable| C
    C -->|APIキー取得| SM
    C -->|GET /denylist<br/>PATCH /denylist/:domain| D
    C -->|ログ出力| CW
    D -->|状態更新| E
    F -->|DNS解決| E
```

### コンポーネント構成

```mermaid
graph LR
    subgraph "Lambda Handler"
        H[handler.ts<br/>action: enable/disable]
    end

    subgraph "Infrastructure"
        NC[NextDNS Client<br/>リトライ付き]
        SEC[Secrets Manager<br/>apiKey + profileId]
        LG[Logger<br/>構造化JSON]
    end

    H --> NC
    H --> SEC
    H --> LG
    NC -->|HTTPS| API[NextDNS API]
```

### 技術スタック概要

- **言語**: TypeScript 5.x
- **ランタイム**: Node.js 22（Lambda最新対応）
- **スケジュール実行**: AWS Lambda + EventBridge Scheduler（cron式、Asia/Tokyo）
- **IaC**: AWS CDK（TypeScript） + cdk-nag
- **シークレット管理**: AWS Secrets Manager（APIキー + プロファイルID）
- **API通信**: Node.js標準 `fetch`（外部依存なし）
- **テスト**: Vitest + fast-check（プロパティベーステスト）
- **クレデンシャル漏洩防止**: git-secrets + husky（pre-commit）
- **デプロイ**: 手動（`npm run deploy`）、CI/CDなし

## 開発ロードマップ

### Phase 1: PoC（完了）

NextDNS APIの疎通確認と拒否リストのactive状態切り替えが可能であることを実証しました。

- ✅ NextDNS APIへの認証・接続確認
- ✅ 拒否リストの取得（GET）
- ✅ ドメインのactive状態切り替え（PATCH）
- ✅ TypeScript + Node.js環境でのAPI呼び出し実装

### Phase 2: スケジューラー実装（完了）

時刻に基づく自動制御の本実装を行いました。

- ✅ スケジュール設定の設計と実装（全ドメイン共通の時間帯）
- ✅ Lambda ハンドラー実装（action: enable/disable で全ドメイン一括制御）
- ✅ NextDNS APIクライアント（リトライ・エラーハンドリング付き）
- ✅ AWS Lambda + EventBridge Scheduler（cron式、Asia/Tokyo）によるインフラ構築（CDK）
- ✅ Secrets Manager によるAPIキー・プロファイルID管理
- ✅ cdk-nag によるセキュリティチェック導入
- ✅ git-secrets + husky による pre-commit クレデンシャル漏洩防止
- ✅ ESLint / Prettier / ユニットテスト / プロパティベーステスト整備
- ✅ 手動デプロイ（`npm run deploy`）による運用

### Phase 3: UI・通知・運用改善（将来検討）

運用性と利便性を向上させる機能を検討します。

- 切り替え実行結果の通知（Slack / LINE等）
- 複数プロファイル対応
- 曜日別スケジュール対応
- CI/CD パイプライン構築
