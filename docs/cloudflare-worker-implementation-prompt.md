# Cloudflare Worker/D1実装依頼メモ

このメモは旧Firestore案を置き換えます。現在の決定はCloudflare Workers + D1 + Firebase Authenticationです。Firestore、Firebase Hosting、Cloud Functions向けの実装は追加しません。

## 実装方針

- Firebase AuthenticationのGoogleログインで得たFirebase IDトークンをWorkerへBearerトークンとして送る。
- Workerで署名、issuer、audience、有効期限を検証し、Firebase UIDをユーザーIDとして使う。
- `RoomData`をUI向けの集約モデルとして維持し、APIアダプターでCloudflare Worker APIと変換する。
- D1を業務データの正本とする。初回移行ではRoom JSONを保持し、メンバーシップを別テーブルで検証する。
- S3/CloudFront経路とデータはRoomごとの移行・照合が終わるまで保持する。

## 必要な作業

1. Firebase Web SDKを追加し、ログイン・ログアウトと環境別設定を実装する。
2. `web/src/api.ts`の保存層をWorker APIアダプターへ分離し、画面コンポーネントから直接fetch/localStorageへ依存しないようにする。
3. 既存機能（Room、レシピ、献立、買い物リスト、招待）のAPI契約を定義し、認可・入力検証・競合処理を実装する。
4. Roomごとに切替可能な設定を用意する。メールアドレスや表示名だけで既存メンバーをFirebase UIDへ自動統合しない。
5. S3 JSONインポーターを冪等にし、件数・必須フィールド・差分を出力する。再実行と復元を確認する。
6. Cloudflare Pages/Workers向けCI/CDをステージングから整備する。AWSデプロイは復活させない。

## セキュリティと移行条件

- すべてのRoom APIでFirebase UIDとD1のメンバーシップを確認する。
- 招待コードはハッシュ保存し、試行回数を制限する。クライアント指定の`members`をRoom更新で採用しない。
- Firebase秘密鍵やCloudflare API tokenをGitへ追加しない。
- 本番データへの接続や本番デプロイを行う前に、ステージングで権限、移行照合、バックアップと復元を確認する。
- AWSの本番リソースは新経路への全Room切替後に削除する。S3データを先に削除しない。

## 完了条件

- WebがFirebaseログイン後にWorker APIを利用し、既存のRoom主要操作ができる。
- 非メンバーと未認証ユーザーのRoomアクセスを拒否する。
- Room JSONのimport/export、差分照合、再実行ができる。
- 開発・ステージング・本番の設定が分離され、デプロイ先をCloudflareに限定できる。
