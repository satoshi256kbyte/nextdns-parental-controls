# Requirements Document

## Introduction

本ドキュメントは、NextDNS拒否リスト（Denylist）のactive状態を時間帯に基づいて自動制御するスケジューラー機能の要件を定義する。保護者が設定したスケジュールに従い、AWS Lambda + EventBridge Schedulerを使用して拒否リストのドメインブロックの有効・無効を自動で切り替える。PoCで検証済みのNextDNS APIを活用し、本番運用可能なシステムとして実装する。

## Glossary

- **Scheduler**: EventBridge Schedulerのトリガーに応じてスケジュール判定とAPI呼び出しを行うLambda関数
- **Schedule_Config**: 時間帯とドメインの対応を定義するスケジュール設定データ
- **NextDNS_Client**: NextDNS APIとのHTTP通信を担当するモジュール
- **Denylist_Entry**: NextDNS拒否リスト内の個別ドメインエントリ（id, active属性を持つ）
- **Time_Window**: ドメインをブロックする開始時刻（HH:mm）と終了時刻（HH:mm）の組み合わせ。タイムゾーンはAsia/Tokyo固定
- **Secrets_Manager**: AWS Secrets ManagerによるAPIキー管理サービス
- **CDK_Stack**: AWS CDKで定義されるインフラストラクチャ構成

## Requirements

### Requirement 1: スケジュール設定の定義と読み込み

**User Story:** 保護者として、ドメインごとにブロックする時間帯を設定したい。それにより、子どもの利用制限を柔軟に管理できる。

#### Acceptance Criteria

1. THE Schedule_Config SHALL JSON形式の設定ファイルとしてリポジトリにコミットする
2. THE Schedule_Config SHALL 対象ドメインとブロック開始時刻（HH:mm）・ブロック終了時刻（HH:mm）を含む
3. THE Schedule_Config SHALL タイムゾーンを`Asia/Tokyo`固定とする
4. THE Schedule_Config SHALL 複数のドメインに対して個別のTime_Windowを設定可能とする
5. WHEN Schedule_Configが読み込まれた際、THE Scheduler SHALL 設定内容のバリデーションを実行する
6. IF Schedule_Configに不正な値が含まれる場合、THEN THE Scheduler SHALL 具体的なエラーメッセージとともに処理を中断する
7. WHEN スケジュールを変更する場合、THE 運用者 SHALL 設定ファイルを編集し`cdk deploy`を再実行する

### Requirement 2: スケジュール判定ロジック

**User Story:** 保護者として、設定した時間帯に基づき自動的にドメインのブロック状態が切り替わってほしい。それにより、手動操作なしで一貫した制御ができる。

#### Acceptance Criteria

1. WHEN Schedulerが実行された際、THE Scheduler SHALL 現在時刻（Asia/Tokyo）とSchedule_Configを比較し、各ドメインの期待されるactive状態を判定する
2. WHILE 現在時刻がTime_Window内である場合、THE Scheduler SHALL 対象ドメインのactive状態をtrueと判定する
3. WHILE 現在時刻がTime_Window外である場合、THE Scheduler SHALL 対象ドメインのactive状態をfalseと判定する
4. WHEN 日をまたぐTime_Window（例: 22:00〜06:00）が設定された場合、THE Scheduler SHALL 正しく判定を行う

### Requirement 3: NextDNS API呼び出しによる状態更新

**User Story:** 保護者として、スケジュール判定結果に基づいてNextDNSの拒否リストが自動更新されてほしい。それにより、設定が実際のDNSフィルタリングに反映される。

#### Acceptance Criteria

1. WHEN Schedulerが期待される状態を判定した後、THE NextDNS_Client SHALL NextDNS APIに対してPATCHリクエストを送信し、各ドメインのactive状態を更新する
2. WHEN 対象ドメインの現在のactive状態が期待される状態と一致する場合、THE Scheduler SHALL 当該ドメインへのAPI呼び出しをスキップする
3. THE NextDNS_Client SHALL X-Api-Keyヘッダーを使用してAPIリクエストを認証する
4. WHEN 複数ドメインの更新が必要な場合、THE Scheduler SHALL 各ドメインを順次処理する

### Requirement 4: エラーハンドリングとリトライ

**User Story:** 保護者として、API呼び出しが一時的に失敗しても自動的にリトライされてほしい。それにより、一時的な障害でスケジュール制御が途切れない。

#### Acceptance Criteria

1. IF NextDNS APIへのリクエストがネットワークエラーで失敗した場合、THEN THE NextDNS_Client SHALL エクスポネンシャルバックオフでリトライする
2. IF NextDNS APIが5xx系エラーを返した場合、THEN THE NextDNS_Client SHALL エクスポネンシャルバックオフでリトライする
3. IF リトライ回数が最大回数に達した場合、THEN THE Scheduler SHALL エラーをログに記録し、次のドメインの処理に進む
4. IF NextDNS APIが401エラーを返した場合、THEN THE Scheduler SHALL 認証エラーをログに記録し、リトライせずに処理を中断する
5. IF NextDNS APIが404エラーを返した場合、THEN THE Scheduler SHALL 対象ドメインが存在しないことをログに記録し、次のドメインの処理に進む

### Requirement 5: シークレット管理

**User Story:** 保護者（運用者）として、APIキーが安全に管理されてほしい。それにより、認証情報の漏洩リスクを最小限に抑えられる。

#### Acceptance Criteria

1. THE Scheduler SHALL NextDNS APIキーをAWS Secrets Managerから取得する
2. THE Scheduler SHALL APIキーをソースコード、環境変数、またはログに出力しない
3. THE CDK_Stack SHALL Lambda関数にSecrets Managerへの読み取り権限のみを付与する

### Requirement 6: AWS インフラストラクチャ構成

**User Story:** 保護者（運用者）として、スケジュール実行基盤がサーバーレスで運用負荷なく動作してほしい。それにより、インフラ管理に手間をかけずに自動制御を実現できる。

#### Acceptance Criteria

1. THE CDK_Stack SHALL Lambda関数とEventBridge Schedulerを定義する
2. THE CDK_Stack SHALL EventBridge Schedulerが定期的にLambda関数を呼び出すよう構成する
3. THE CDK_Stack SHALL Lambda関数に必要最小限のIAMロールを付与する
4. THE CDK_Stack SHALL cdk-nagによるセキュリティチェックに合格する
5. THE CDK_Stack SHALL AWS SAM CLIによるローカルテストが可能な構成とする

### Requirement 7: ログ出力

**User Story:** 保護者（運用者）として、各実行の結果をログで確認したい。それにより、スケジュール制御が正常に動作していることを監視できる。

#### Acceptance Criteria

1. WHEN Schedulerが実行された際、THE Scheduler SHALL 実行開始時刻、対象ドメイン数、処理結果をCloudWatch Logsに出力する
2. WHEN ドメインのactive状態を変更した際、THE Scheduler SHALL 対象ドメイン名、変更前後のactive状態をログに出力する
3. WHEN ドメインのactive状態が既に期待通りである場合、THE Scheduler SHALL スキップした旨をログに出力する
4. IF エラーが発生した場合、THEN THE Scheduler SHALL エラー内容、対象ドメイン、リトライ回数をログに出力する

### Requirement 8: コード品質とテスト

**User Story:** 開発者として、コード品質を維持しリグレッションを防止したい。それにより、安全にコードを変更・拡張できる。

#### Acceptance Criteria

1. THE Scheduler SHALL ESLintによる静的解析チェックに合格する
2. THE Scheduler SHALL Prettierによるフォーマットルールに準拠する
3. THE Scheduler SHALL gitleaksによるクレデンシャル漏洩チェックに合格する
4. THE Scheduler SHALL Vitestによるユニットテストを備える
5. THE Scheduler SHALL fast-checkによるプロパティベーステストをスケジュール判定ロジックに対して備える
6. FOR ALL 有効なSchedule_ConfigとTime_Window、スケジュール判定の結果をJSON化し再パースした場合、THE Scheduler SHALL 同一の判定結果を返す（ラウンドトリッププロパティ）
7. FOR ALL 任意の時刻、THE Scheduler SHALL Time_Window内ならtrue、Time_Window外ならfalseを返す（相互排他プロパティ）
8. THE CDK_Stack SHALL スナップショットテストを備え、意図しないインフラ変更を検出する
