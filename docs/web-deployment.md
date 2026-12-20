# Web/APIデプロイ移行

## 現在の状態

AWSのS3・CloudFrontへのGitHub Actionsデプロイは停止済みです。`deploy-web.yml`は削除してあり、Webの変更を`main`へマージしてもAWSへCDされません。AWS上の既存サイトとデータはまだ稼働中で、移行が済むまで削除しません。

現行Webクライアントは既定ではS3/CloudFrontのRoom JSONを使います。`VITE_API_BASE_URL`とFirebase Web設定を指定すると、Googleログイン後にCloudflare Worker APIへ接続する開発経路が使えます。Worker API接続とデータ移行は未完了です。AWS配信はRoom切替完了まで稼働させます。

## 目標構成

- Cloudflare Pages: React Web配信
- Cloudflare Workers: 認証済みAPI
- Cloudflare D1: Roomデータとメンバーシップ
- Firebase Authentication: GoogleログインとFirebase UID
- Cloudflare DNS: `meal-room.link`のレコード管理

環境ごとにCloudflare Worker、D1データベース、Firebaseプロジェクトを分けます。秘密値はGitHub Actions secretsまたはCloudflare secretsへ置き、FirebaseのWebクライアント設定と混同しません。

## 移行手順

1. ステージング用FirebaseプロジェクトとCloudflareリソースを用意し、WorkerのD1マイグレーションを適用する。
2. Reactの保存層をAPIアダプターへ切り替え、Firebase GoogleログインとWorkerのBearerトークン認証を接続する。
3. S3 JSONを読み取り専用で取り込み、件数と主要フィールドをRoom単位で照合する。
4. テストRoomから切り替えて同期、招待、競合、復元を確認する。
5. 全Roomの切替とデータ照合、独自ドメイン切替を終えた後にAWSのWeb/APIリソースを停止・削除する。S3原本は合意済みの保管期間が終わるまで保持する。

## CI/CD

`.github/workflows/web-build.yml`はPRとブランチでWeb/Flutterのビルド検証を行います。AWSへのデプロイJobはありません。Cloudflare PagesとWorkersの本番デプロイは、環境・Secrets・データ移行手順が整うまで追加しません。

## AWSリソース削除の前提

ローカルAWSアカウントが本番デプロイ先と一致することを確認し、削除対象のスタック、CloudFront、S3、API Gateway、Lambdaを一覧化します。Roomデータを含むS3はバックアップと復元を確認する前に削除しません。AWS削除の実施記録と復元期限を残します。
