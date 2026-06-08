# Design Document

## Overview

本設計は、NextDNS APIを使用して拒否リスト（Denylist）のactive状態を切り替えられることを検証するPoCスクリプトと、関連ドキュメントの構成を定義する。

PoCの目的は以下の3点を確認すること：
1. NextDNS APIへの認証と疎通が正常に行えること
2. 拒否リスト内ドメインのactive状態をAPI経由で切り替えられること
3. 上記の結果をもとに本開発に向けたドキュメントを整理すること

スケジュール実行基盤は不要で、手動実行できるスクリプトレベルの構成とする。

## Architecture

```mermaid
graph TD
    A[開発者] -->|手動実行| B[PoCスクリプト<br/>scripts/poc.ts]
    B -->|HTTPS| C[NextDNS API<br/>api.nextdns.io]
    C -->|JSON Response| B
    B -->|コンソール出力| A

    D[環境変数 .env] -->|API_KEY<br/>PROFILE_ID<br/>TARGET_DOMAIN| B
```

### 構成方針

- **言語**: TypeScript（型安全性とNode.jsエコシステムの活用）
- **実行環境**: Node.js（tsx で直接実行）
- **HTTPクライアント**: Node.js標準の`fetch`（外部依存を最小化）
- **設定管理**: `.env`ファイル + `dotenv`
- **出力**: コンソール（stdout）へのログ出力

## Components and Interfaces

### ディレクトリ構成

```
nextdns-parental-controls/
├── scripts/
│   └── poc.ts              # PoCメインスクリプト
├── src/
│   └── nextdns-client.ts   # NextDNS APIクライアント
├── docs/
│   ├── poc-report.md       # PoC検証レポート
│   ├── product-overview.md # プロダクト概要
│   └── tech-stack.md       # 技術スタック
├── .env.example            # 環境変数テンプレート
├── package.json
└── tsconfig.json
```

### NextDNS APIクライアント (`src/nextdns-client.ts`)

```typescript
interface NextDnsClientConfig {
  apiKey: string;
  profileId: string;
  baseUrl?: string; // default: "https://api.nextdns.io"
}

interface DenylistEntry {
  id: string;      // ドメイン名
  active: boolean;
}

interface ApiResponse<T> {
  data: T;
  errors?: Array<{ code: string; detail: string }>;
}

class NextDnsClient {
  constructor(config: NextDnsClientConfig);

  /** 拒否リスト一覧を取得 */
  getDenylist(): Promise<DenylistEntry[]>;

  /** 指定ドメインのactive状態を更新 */
  updateDenylistEntry(domain: string, active: boolean): Promise<void>;
}
```

### PoCスクリプト (`scripts/poc.ts`)

スクリプトは以下の手順で検証を実行する：

1. 環境変数から設定を読み込む
2. NextDNS APIに接続し拒否リストを取得（認証確認）
3. 対象ドメインのactive状態を`false`に変更
4. 再度拒否リストを取得し、変更が反映されたことを確認
5. 対象ドメインのactive状態を`true`に戻す
6. 再度拒否リストを取得し、復元を確認
7. 各ステップの結果をコンソールに出力

## Data Models

### 環境変数

| 変数名 | 説明 | 例 |
|--------|------|-----|
| `NEXTDNS_API_KEY` | NextDNS APIキー | `a8f4e42e896ff37f...` |
| `NEXTDNS_PROFILE_ID` | プロファイルID | `abc123` |
| `TARGET_DOMAIN` | 検証対象ドメイン | `example.com` |

### APIリクエスト/レスポンス

#### GET /profiles/:profile/denylist

レスポンス:
```json
{
  "data": [
    { "id": "badwebsite.com", "active": true },
    { "id": "pornhub.com", "active": false }
  ]
}
```

#### PATCH /profiles/:profile/denylist/:domain

リクエストボディ:
```json
{ "active": false }
```

レスポンス: HTTPステータス 200（成功時）

## Error Handling

### エラーハンドリング方針

PoCスコープのため、シンプルなエラーハンドリングとする。

| エラーケース | 対応 |
|-------------|------|
| 環境変数未設定 | エラーメッセージを表示して終了 |
| 認証失敗（401） | APIキーの確認を促すメッセージを表示して終了 |
| プロファイル不明（404） | プロファイルIDの確認を促すメッセージを表示して終了 |
| 対象ドメイン未存在 | 拒否リストにドメインが存在しない旨を表示して終了 |
| ネットワークエラー | エラー内容を表示して終了 |
| その他APIエラー（400等） | レスポンスのerrorsフィールドを表示して終了 |

### エラー出力形式

```
[ERROR] 認証に失敗しました。NEXTDNS_API_KEYを確認してください。
        Status: 401
        Response: {"errors":[{"code":"unauthorized"}]}
```

## Testing Strategy

### PBTの不適用について

本PoCは以下の理由からProperty-Based Testingの対象外とする：

- コアロジックがNextDNS外部APIへのHTTPリクエストであり、純粋関数ではない
- 入力パターンが限定的（固定の環境変数から読み込む）
- 実行にはリアルなNextDNSアカウントとAPIキーが必要
- PoCスコープであり、テストの作成コストに見合わない

### 検証方法

PoCスコープのため、自動テストは作成せず、手動実行による確認を行う。

| 検証項目 | 確認方法 |
|---------|---------|
| API疎通 | スクリプト実行時のHTTP 200応答 |
| 拒否リスト取得 | コンソール出力でリスト内容を目視確認 |
| active=false切り替え | PATCH後のGETで対象ドメインがfalseになることを確認 |
| active=true切り替え | PATCH後のGETで対象ドメインがtrueになることを確認 |
| エラーハンドリング | 意図的に誤った設定で実行し、エラーメッセージを確認 |

### 本開発時のテスト方針（参考）

本開発に移行する際は以下のテスト戦略を採用する予定：
- **ユニットテスト**: APIクライアントのモックを用いたロジックテスト
- **統合テスト**: 実際のNextDNS APIを使用したE2Eテスト（CI環境で実行）
- **スナップショットテスト**: ドキュメント生成のテンプレート確認
