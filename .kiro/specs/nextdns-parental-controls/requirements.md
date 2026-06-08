# Requirements Document

## Introduction

NextDNSの拒否リスト（カスタムドメインリスト）には時間帯によるON・OFF制御機能がない。本PoCは、NextDNS APIを実際に呼び出して拒否リストのactive状態を切り替えられることを検証し、その結果を踏まえて本開発に向けたプロダクト概要と技術スタックを整理することを目的とする。

## Glossary

- **NextDNS_API**: NextDNSが提供するRESTful API（エンドポイント: `https://api.nextdns.io/`）
- **Denylist**: NextDNSプロファイルに設定されたカスタムドメイン拒否リスト
- **Profile_ID**: NextDNSプロファイルを一意に識別するID
- **API_Key**: NextDNS APIの認証に使用するキー（X-Api-Keyヘッダー）
- **Target_Domain**: 検証対象の拒否リスト内ドメイン

## Requirements

### Requirement 1: NextDNS API疎通確認

**User Story:** 開発者として、NextDNS APIに正常に接続できることを確認したい。それにより、本開発の前提条件を検証したい。

#### Acceptance Criteria

1. WHEN API_Keyを使用してNextDNS_APIにリクエストを送信した場合、THE PoCスクリプト SHALL HTTPステータス200の受信およびレスポンスボディの内容を検証して認証が成功したことを確認する
2. WHEN プロファイルの拒否リストを取得するGETリクエストを送信した場合、THE PoCスクリプト SHALL 現在の拒否リスト一覧を取得し表示する

### Requirement 2: 拒否リストのactive状態切り替え検証

**User Story:** 開発者として、APIで拒否リストのドメインのactive状態を切り替えられることを確認したい。それにより、時間帯制御の実現可能性を証明したい。

#### Acceptance Criteria

1. WHEN Target_Domainに対してactive=falseのPATCHリクエストを送信した場合、THE PoCスクリプト SHALL ドメインが無効化されることを確認する
2. WHEN Target_Domainに対してactive=trueのPATCHリクエストを送信した場合、THE PoCスクリプト SHALL ドメインが有効化されることを確認する
3. WHEN 各操作の結果を受信した場合、THE PoCスクリプト SHALL レスポンスステータスとボディをコンソールに出力する

### Requirement 3: PoC検証レポート作成

**User Story:** 開発者として、PoCの検証結果をドキュメント化したい。それにより、本開発の判断材料とチームへの共有を行いたい。

#### Acceptance Criteria

1. THE PoC SHALL docs/poc-report.mdに検証結果レポートを作成する
2. THE レポート SHALL 検証手順、APIリクエスト・レスポンスの例、成功・失敗の判定結果、制約事項を含む
3. THE レポート SHALL 本開発へ進む際の推奨事項を含む

### Requirement 4: プロダクト概要ドキュメント作成

**User Story:** 開発者として、本開発に向けたプロダクトの全体像を整理したい。それにより、プロジェクトの目的とスコープをチームで共有できるようにしたい。

#### Acceptance Criteria

1. THE PoC SHALL docs/product-overview.mdにプロダクト概要ドキュメントを作成する
2. THE プロダクト概要 SHALL システムの目的、解決する課題、主要機能を含む
3. THE プロダクト概要 SHALL アーキテクチャ概要と構成図を含む
4. THE プロダクト概要 SHALL 今後の開発ロードマップの概要を含む

### Requirement 5: 技術スタックドキュメント作成

**User Story:** 開発者として、本開発で採用する技術スタックを整理したい。それにより、開発環境の構築と技術選定の根拠を明確にしたい。

#### Acceptance Criteria

1. THE PoC SHALL docs/tech-stack.mdに技術スタックドキュメントを作成する
2. THE 技術スタック SHALL 採用する言語・ランタイムとその選定理由を含む
3. THE 技術スタック SHALL インフラ・スケジュール実行基盤の候補と選定理由を含む
4. THE 技術スタック SHALL 依存ライブラリ・ツールの一覧を含む
