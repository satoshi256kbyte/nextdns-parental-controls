# NextDNS Parental Controls

NextDNSの拒否リスト（Denylist）をスケジュールに基づいて自動制御するシステム。

## PoC スクリプトの実行方法

### 前提条件

- Node.js 22 以上
- NextDNS アカウントと有効なAPIキー
- 拒否リストに登録済みのドメインが1つ以上存在すること

### セットアップ

```bash
# 依存パッケージのインストール
npm install

# 環境変数ファイルを作成
cp .env.example .env
```

`.env` を編集し、以下の値を設定:

```
NEXTDNS_API_KEY=あなたのAPIキー
NEXTDNS_PROFILE_ID=あなたのプロファイルID
TARGET_DOMAIN=拒否リストに存在するドメイン
```

### 実行

```bash
npm run poc
```

### 検証内容

スクリプトは以下の5ステップを順番に実行します:

1. 拒否リスト取得（API疎通確認）
2. 対象ドメインを `active=false` に変更
3. 変更が反映されたことを確認
4. 対象ドメインを `active=true` に復元
5. 復元が反映されたことを確認

すべてのステップが成功すると `=== PoC検証完了: すべてのステップが成功しました ===` と表示されます。

## ドキュメント

- [PoC検証レポート](docs/poc-report.md)
- [プロダクト概要](docs/product-overview.md)
- [技術スタック](docs/tech-stack.md)
