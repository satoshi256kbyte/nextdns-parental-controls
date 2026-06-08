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
| スケジュールベース制御 | 設定した時間帯に基づき、拒否リストのドメインを自動で有効化・無効化 |
| NextDNS API連携 | NextDNS APIを通じてDenylistのactive状態をリアルタイムに変更 |
| 複数ドメイン対応 | 複数のドメインに対して個別のスケジュールを設定可能 |
| 実行ログ | 各切り替え操作の結果をログとして記録 |

## アーキテクチャ概要

### システム構成図

```mermaid
graph TB
    subgraph "保護者"
        A[スケジュール設定<br/>設定ファイル / UI]
    end

    subgraph "スケジュール実行基盤 (AWS)"
        B[EventBridge Scheduler]
        C[Lambda<br/>TypeScript + Node.js 22]
    end

    subgraph "NextDNS"
        D[NextDNS API<br/>api.nextdns.io]
        E[拒否リスト<br/>Denylist]
    end

    subgraph "子どものデバイス"
        F[DNS問い合わせ]
    end

    A -->|スケジュール定義| B
    B -->|定時トリガー| C
    C -->|PATCH /denylist/:domain<br/>active: true/false| D
    D -->|状態更新| E
    F -->|DNS解決| E
```

### コンポーネント構成

```mermaid
graph LR
    subgraph "アプリケーション"
        S[スケジューラー] --> NC[NextDNS Client]
        S --> CF[設定ファイル読み込み]
        S --> LG[ログ出力]
    end

    NC -->|HTTPS| API[NextDNS API]
    CF -->|読み込み| JSON[schedule.json]
```

### 技術スタック概要

- **言語**: TypeScript 6.x
- **ランタイム**: Node.js 22（Lambda最新対応）
- **スケジュール実行**: AWS Lambda + EventBridge Scheduler
- **IaC**: AWS CDK（TypeScript） + cdk-nag
- **API通信**: Node.js標準 `fetch`（外部依存なし）
- **テスト**: Vitest + fast-check（プロパティベーステスト）
- **デプロイ**: 手動（`cdk deploy`）、CI/CDなし

## 開発ロードマップ

### Phase 1: PoC（完了）

NextDNS APIの疎通確認と拒否リストのactive状態切り替えが可能であることを実証しました。

- ✅ NextDNS APIへの認証・接続確認
- ✅ 拒否リストの取得（GET）
- ✅ ドメインのactive状態切り替え（PATCH）
- ✅ TypeScript + Node.js環境でのAPI呼び出し実装

### Phase 2: スケジューラー実装

時間帯に基づく自動制御の本実装を行います。

- スケジュール設定の設計と実装
- スケジューラーロジックの実装（時刻判定 → API呼び出し）
- AWS Lambda + EventBridge Scheduler によるインフラ構築（CDK）
- cdk-nag によるセキュリティチェック導入
- Lint / Format / ユニットテスト / プロパティベーステスト整備
- 手動デプロイ（`cdk deploy`）による運用

### Phase 3: UI・通知・運用改善（将来検討）

運用性と利便性を向上させる機能を検討します。

- 切り替え実行結果の通知（Slack / LINE等）
- 複数プロファイル対応
- 曜日別スケジュール対応
- CI/CD パイプライン構築
