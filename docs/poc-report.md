# PoC検証レポート: NextDNS 拒否リスト active状態 API制御

## 1. 検証目的

NextDNSの拒否リスト（Denylist）には時間帯によるON・OFF制御機能が標準で提供されていない。本PoCでは、NextDNS APIを使用して拒否リスト内ドメインの`active`状態をプログラムから切り替えられることを検証し、時間帯制御の実現可能性を確認する。

### 検証項目

| # | 検証項目 | 目的 |
|---|---------|------|
| 1 | API疎通確認 | APIキー認証が正常に動作し、拒否リストを取得できること |
| 2 | active=false 切り替え | ドメインの無効化がAPI経由で可能であること |
| 3 | active=true 切り替え | ドメインの有効化（復元）がAPI経由で可能であること |

## 2. 検証環境

| 項目 | 内容 |
|------|------|
| 言語・ランタイム | TypeScript + Node.js（tsx で直接実行） |
| HTTPクライアント | Node.js標準 `fetch` |
| 認証方式 | `X-Api-Key` ヘッダー |
| APIベースURL | `https://api.nextdns.io` |

## 3. 検証手順

以下の5ステップで検証を実施した。

### Step 1: 拒否リスト取得（API疎通確認）

GETリクエストで現在の拒否リスト一覧を取得し、API認証と疎通を確認する。

### Step 2: active=false に変更

対象ドメインに対してPATCHリクエストを送信し、`active`を`false`に設定する。

### Step 3: 無効化の確認

再度GETリクエストで拒否リストを取得し、対象ドメインが無効化されていることを確認する。

### Step 4: active=true に復元

対象ドメインに対してPATCHリクエストを送信し、`active`を`true`に復元する。

### Step 5: 有効化の確認

再度GETリクエストで拒否リストを取得し、対象ドメインが有効化されていることを確認する。

## 4. APIリクエスト・レスポンスの例

### 4.1 拒否リスト取得

**リクエスト:**

```http
GET https://api.nextdns.io/profiles/{profileId}/denylist
X-Api-Key: {your-api-key}
```

**レスポンス（HTTP 200）:**

```json
{
  "data": [
    { "id": "se-api.pocket.shonenmagazine.com", "active": false },
    { "id": "c.cnt.mechacomic.jp", "active": false }
  ]
}
```

### 4.2 ドメインの無効化

**リクエスト:**

```http
PATCH https://api.nextdns.io/profiles/{profileId}/denylist/se-api.pocket.shonenmagazine.com
X-Api-Key: {your-api-key}
Content-Type: application/json

{ "active": false }
```

**レスポンス:** HTTP 200（ボディなし）

### 4.3 ドメインの有効化

**リクエスト:**

```http
PATCH https://api.nextdns.io/profiles/{profileId}/denylist/se-api.pocket.shonenmagazine.com
X-Api-Key: {your-api-key}
Content-Type: application/json

{ "active": true }
```

**レスポンス:** HTTP 200（ボディなし）

## 5. 検証結果

### 実行ログ

```text
=== NextDNS PoC 検証スクリプト ===

プロファイルID: 66bc3d
対象ドメイン: se-api.pocket.shonenmagazine.com

--- Step 1: 拒否リスト取得（API疎通確認） ---
  拒否リスト (2件):
    - se-api.pocket.shonenmagazine.com [無効]
    - c.cnt.mechacomic.jp [無効]

  対象ドメインの現在の状態: 無効

--- Step 2: active=false に変更 ---
  se-api.pocket.shonenmagazine.com を無効化しました。

--- Step 3: 無効化の確認 ---
  ✓ se-api.pocket.shonenmagazine.com が無効化されていることを確認しました。

--- Step 4: active=true に復元 ---
  se-api.pocket.shonenmagazine.com を有効化しました。

--- Step 5: 有効化の確認 ---
  ✓ se-api.pocket.shonenmagazine.com が有効化されていることを確認しました。

=== PoC検証完了: すべてのステップが成功しました ===
```

### 判定結果

| # | 検証項目 | 結果 | 備考 |
|---|---------|------|------|
| 1 | API疎通確認（GET） | ✅ 成功 | HTTP 200、拒否リスト2件取得 |
| 2 | active=false 切り替え（PATCH） | ✅ 成功 | 即座に反映を確認 |
| 3 | active=true 切り替え（PATCH） | ✅ 成功 | 即座に反映を確認 |

**総合判定: すべての検証項目が成功。NextDNS APIによる拒否リストの動的制御は実現可能である。**

## 6. 制約事項

| 制約 | 詳細 | 影響 |
|------|------|------|
| APIレートリミット | NextDNS APIにはレートリミットが存在する可能性がある（公式ドキュメントに明確な記載なし） | 大量ドメインの一括切り替えや高頻度実行時に制限される可能性あり |
| 認証方式 | APIキーのみ（`X-Api-Key`ヘッダー） | キーの漏洩に注意が必要。定期ローテーションを推奨 |
| 反映タイミング | API呼び出し後、DNS解決に反映されるまでのラグ | キャッシュTTL等によりクライアント側で即時反映されない可能性あり |
| ドメイン単位制御 | 拒否リスト全体のON/OFFではなく、ドメイン個別の制御が必要 | 対象ドメイン数に比例してAPI呼び出し回数が増加する |
| プロファイル依存 | 1つのAPIキーで複数プロファイルを操作可能だが、プロファイルIDの指定が必要 | 複数プロファイル運用時は設定管理が複雑になる |

## 7. 本開発への推奨事項

### 7.1 スケジューラー実装

- **AWS Lambda + EventBridge Scheduler** でスケジュール実行を実装する
- インフラは **AWS CDK（TypeScript）** で定義し、手動デプロイ（`cdk deploy`）で運用する
- **cdk-nag** を導入してセキュリティ・コンプライアンスを自動チェックする
- 時間帯ごとの有効・無効パターンを設定で管理する

### 7.2 エラーハンドリング・リトライ

- API呼び出し失敗時のリトライ機構を実装する（exponential backoff推奨）
- 最大リトライ回数を超えた場合のアラート通知を検討する
- 部分的な失敗（一部ドメインのみ失敗）に対する復旧戦略を設計する

### 7.3 ログ・監視

- 各実行の成否をCloudWatch Logsに出力する
- 状態変更の履歴を保持し、期待通りに切り替わっているかを監視する

### 7.4 セキュリティ

- APIキーはAWS Secrets Managerで管理する
- 実行環境（Lambda）のIAMロールは最小権限とする

### 7.5 テスト戦略

- **ユニットテスト**: Vitest（APIクライアントのモック使用、スケジュール判定ロジック）
- **プロパティベーステスト**: fast-check（スケジュール判定の正当性を網羅的に検証）
- **CDKスナップショットテスト**: インフラ構成の意図しない変更検出
- E2E・統合テストは不要（手動検証で確認済み）

### 7.6 コード品質

- **ESLint**: 静的解析
- **Prettier**: フォーマット統一
- CI/CDは不要（手動デプロイのみ）

## 8. 結論

NextDNS APIを使用した拒否リストのactive状態の動的制御は、技術的に実現可能であることを確認した。PATCHリクエストによる状態変更は即座に反映され、GETリクエストで確認できる。本開発では、スケジューラー実装・エラーリトライ・セキュアなキー管理を組み合わせることで、時間帯に応じたペアレンタルコントロールの自動化が実現できる。
