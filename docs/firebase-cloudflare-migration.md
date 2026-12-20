# Firebase Authentication・Cloudflareへの移管方針

更新日: 2026-12-20

## 目的と決定した構成

既存WebはS3・CloudFrontで配信され、Room JSONもAWS S3へ保存しています。データを保持しながらRoom単位で段階移行します。

| サービス | 役割 |
| --- | --- |
| Firebase Authentication | Googleログイン、Firebase UIDの発行 |
| Cloudflare Workers | Firebase IDトークンを検証しRoom APIを提供 |
| Cloudflare D1 | Room JSON、Firebase UID、Roomメンバーシップを保存 |
| Cloudflare Pages | React Webの静的配信 |
| Cloudflare DNS | アプリ/APIドメインのDNS管理 |
| AWS S3・CloudFront | 切替完了まで現行サービスと移行元データを保持 |

Cloudflare Workers + D1 + Firebase Authenticationを採用します。Firestore、Firebase Hosting、Cloud Functionsは今回の構成に含めません。D1の初期段階ではRoom全体JSONを保存し、利用要件が固まってから必要に応じて正規化します。

## 認証とアクセス制御

クライアントはFirebase AuthenticationでGoogleログインし、Firebase IDトークンを`Authorization: Bearer`でWorkerへ送ります。WorkerはFirebaseの公開鍵を使って署名、`aud`、`iss`、`exp`を検証します。Firebase UIDを利用者IDとし、端末IDやメールアドレスを認可根拠にしません。

Workerは各Roomリクエストで`room_members`を照合します。Room JSON更新では、クライアントから届いたメンバー一覧を信頼せず、招待参加などの専用処理でのみメンバーシップを変更します。招待コードはハッシュ保存し、試行回数制限を追加してから本番公開します。

## データ移行

S3 JSONを読み取り、検証・正規化してD1へ移します。Room IDと元データ識別子を使って再実行可能にし、移行状態を記録します。Room、メンバー、レシピ、献立、買い物項目の件数と重要フィールドをRoom単位で照合します。部分失敗後の再開と復元もリハーサルします。

既存S3オブジェクトは移行中に上書き・削除しません。新旧へ無条件に二重書き込みしません。名前やメールだけで旧メンバーをFirebase UIDへ自動統合せず、招待コードまたはホスト承認で明示的に結び付けます。

## 段階移行

1. AWS本番アカウントの読み取り権限を用意し、S3全量、Room数、デプロイ経路、費用を棚卸しする。読み取り専用スナップショットと復元手順を確認する。
2. 開発・ステージングのFirebaseプロジェクト、Cloudflare Worker、D1、Pagesを分離して用意する。
3. Webの保存層をWorker APIへ接続し、Firebaseログイン、Room権限、同期の主要動作をステージングで確認する。
4. テストRoomと希望する少数Roomを移行し、データ差分、同期遅延、エラー、復元を観測する。
5. 照合済みRoomから対象を広げる。全Roomの切替、ドメイン切替、利用確認を終えるまではAWSを停止しない。
6. AWS本番アカウントでデプロイ停止、バックアップ、削除対象と保管期限を確認してからAWSリソースを削除する。

AWSのGitHub ActionsデプロイWorkflowは削除済みで、再デプロイは停止しています。現在のローカルAWS認証は本番デプロイ先アカウントと異なるため、AWS実リソースの削除は本番アカウントの認証を得てから実施します。

## 現在のコード状態

- `backend/cloudflare/`にFirebaseトークン検証、D1スキーマ、基本Room APIがあります。
- WebクライアントにはWorker API + Firebase Googleログインの任意接続を追加済み。`VITE_API_BASE_URL`が空なら現行AWS経路を維持する。
- Firebaseプロジェクト`meal-room`の既存Webアプリ`meal-room-web`を選択し、Web設定をローカルに反映した。Googleプロバイダと`localhost`のAuthorized domain設定は未完了。
- Worker APIは未デプロイ。Cloudflare認証、D1開発DB、ステージングデプロイとFirebase接続確認が残る。
- 本番用Cloudflare/Firebaseの独自ドメイン設定はまだない。

## 先に完了させる項目

- Worker APIの入力検証、競合処理、招待コード試行制限とテスト。
- Firebaseログインと既存Roomメンバーを結ぶ利用者導線。
- Web APIアダプターと切替可能な設定。
- S3 JSONインポーター、差分レポート、再実行と復元確認。
- ステージング/本番環境のSecrets、バックアップ、監視と費用上限。
- Cloudflare Pages/Workersの本番デプロイWorkflow。
