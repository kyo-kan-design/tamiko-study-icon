# TAMIKO 学習チェック V3.4 — Vercel移行版（3.4.1）

## 移行方針
- 既存 Apps Script は変更しない。initialSetup も実行しない。
- 現行の Google スプレッドシート（学習タスク・チェック履歴・週設定・日別達成・教材進度）をデータの唯一の保存先として使う。初期化、シートの作り直し、記録コピーはしない。
- 保護者が管理する Vercel のサーバーだけが Google Sheets API に認証する。利用者は Google ログイン不要。保護者が選んだ強い合言葉による共有アクセス、署名付き HttpOnly Cookie（30日）。
- V3.4 の HTML/CSS、科目色、曜日と日付、習慣、学習チェック、必須とパーフェクトのご褒美、紙吹雪、教材進度、テスト週の入れ替え、更新ボタンを維持。連続日数の即時計算も修正。節目 5、10、20、30、50、その後25日毎はテキストだけ（キャラクターなし）。
- 既存専用アイコンをサイト自身から配信。Android向け192/512pxアイコン、マニフェスト付き。インターネット接続は必須。

## 1. 作業前の保護
1. 既存スプレッドシートを開いて「ファイル」→「コピーを作成」でバックアップ（コピーは移行先には使わない）。
2. 既存 GitHub リポジトリの main から新しいブランチ（例: tamiko-v34-vercel）を作る。現在のファイルは消さない。
3. 既存 Google Apps Script のコード・デプロイはそのまま残す。
4. 既存シートの共有は制限付きとし、家族と今回の専用サービスアカウントに限る。旧 Apps Script が全員公開のままなら、移行確認後に必要に応じて保護者だけに制限する（旧アプリ自体は削除しない）。

## 2. Google Cloud 設定（保護者のみ）
1. https://console.cloud.google.com/ を保護者のGoogleアカウントで開く。
2. プロジェクトを選択するか新規作成（例: tamiko-study）。
3. https://console.cloud.google.com/apis/library/sheets.googleapis.com で Google Sheets API を有効化する。
4. https://console.cloud.google.com/iam-admin/serviceaccounts でサービスアカウントを作成する（例: tamiko-study-api）。Cloud IAM ロールは付与不要。ドメイン全体の委任も不要。
5. 作成したサービスアカウントのメールアドレスを控える。
6. サービスアカウントを選択 →「キー」→「鍵を追加」→「新しい鍵を作成」→ JSON。組織ポリシーで作成不可なら管理者に相談し、ポリシーを無理に変更しない。
7. 既存のスプレッドシートを開き「共有」から専用サービスアカウントのメールアドレスだけを「編集者」として追加。リンクを知っている全員への公開は不要。

公式: https://developers.google.com/workspace/guides/create-credentials

## 3. Vercel の既存プロジェクトに環境変数
保護者が https://vercel.com/dashboard で目的のプロジェクトを選択し、Settings → Environment Variables へ。
Production と Preview（プレビューテスト用）を選ぶ。秘密情報は Secret（旧名称 Sensitive）で保存。

| 変数 | 値 |
|---|---|
| GOOGLE_SPREADSHEET_ID | 既存シートURLの /d/ と /edit の間のID |
| GOOGLE_SERVICE_ACCOUNT_EMAIL | JSON の client_email |
| GOOGLE_PRIVATE_KEY | JSON の private_key（BEGIN/END 行を含む全文。改行または文字列の \\n を受け付ける） |
| APP_PASSWORD | 保護者が作る20文字以上のランダムな合言葉 |
| SESSION_SECRET | 合言葉とは別の32文字以上のランダムな秘密文字列 |

Mac ターミナルで合言葉とセッション秘密鍵を生成する例:
```sh
openssl rand -hex 16
openssl rand -hex 32
```
1行目を合言葉、2行目をセッション秘密鍵に利用。合言葉は保護者が娘に入力してあげる。秘密鍵やJSON 全文は GitHub にアップロードしたりチャットに貼ったりしない。JSON ファイルを安全に管理する。漏えい時は Google Cloud で鍵を無効化・再発行、Vercel の変数と合言葉も変更して再デプロイ。セッションは合言葉または SESSION_SECRET 変更で失効する。

公式: https://vercel.com/docs/environment-variables

## 4. 既存 GitHub リポジトリへ追加・Vercel デプロイ
1. ZIPを展開し、この README と同じ階層のファイル・フォルダを既存リポジトリのルートに追加する。既存 tamiko-icon.png や他ファイルは消さず、新規ブランチで作業する。
2. GitHub Desktop または Git CLI を使うと、隠しファイル .gitignore / .env.example とフォルダー構造を保ったまま追加しやすい。鍵JSON と本物の .env は絶対に含めない。
3. Vercel の対象プロジェクト Settings → Git で接続先リポジトリを確認。Build & Development Settings で Framework Preset を Other、Root Directory をリポジトリルート、Output Directory を public とする（vercel.json にも設定済み）。API フォルダはルートに置いたままにする。
4. ブランチを push して Preview Deployment を開く。Preview の Vercel Authentication が有効なら親だけが確認する。娘向け本番は Vercel アカウントログインを要求しない設定にし、アプリ自身の合言葉で保護する。
5. 次の確認リストを終えたら main にマージし、Production デプロイを確認。同じ既存ドメイン（予定: https://tamiko-study-icon.vercel.app/ ）を使用。
6. 既存の /tamiko-icon.png のURLは新しい public/tamiko-icon.png で引き続き配信。旧Apps Script のアイコンリンクも維持される。
7. 失敗したら Vercel → Deployments で以前の本番デプロイに戻す。スプレッドシートは初期化しない。

## 5. 確認リスト（実データ接続前後）
- 未認証で学習データを取得できない、誤った合言葉でログインできない。
- 標準の5シートのヘッダーと列順を確認。教材進度の有効と完了はF/G列。
- 正しい合言葉で現行スプレッドシートの週・学習内容・チェック・教材進度・連続日数が一致する。
- 読み込みだけではスプレッドシートに書き込まれない。
- 1件チェックして「チェック履歴」に完了・更新日時、「日別達成」に該当曜日が反映される。チェックを外す操作も確認して元の状態に戻す。
- テスト週モード、教材進度、更新、リセット確認、紙吹雪（端末の動きを減らす設定では無効）、必須クリアとパーフェクトを確認。
- 過去の週の履歴が消えていない。月曜に前週から連続日数が続く。
- 旧 Apps Script URL が残っており、旧アイコンURLも表示できる。
- 本番URLを娘のSamsung AndroidのChromeで開けることを確認。保護者管理のブラウザのサイト許可が必要なら保護者が承認。Google の年齢設定を変更する必要はない。

## 6. Androidのホーム画面
Chromeで本番URLを開く → 合言葉を入力 → 右上の「︙」→「アプリをインストール」または「ホーム画面に追加」。機種・Chromeの版によって表記は異なる。既存の古いショートカットは新しい方が動作してから削除する。iPhoneはSafariの共有からホーム画面に追加。

## 7. 検証状況・注意
- `npm test` でデータ処理、週またぎ、テスト週、教材、履歴保護、認証関連の8テストが通過。
- 実アカウント・本番デプロイ・Android端末は未確認。接続後に上記チェックを実施。
- APIは同一オリジン、署名Cookie、固定アクション、サーバー側のタスク照合、書き込み時の週チェック、キャッシュ無効化を実装。ログイン失敗の制限はサーバーインスタンス単位の簡易方式。公開運用ではVercel Firewallのレート制限も検討する。
- 1端末内は保存を順番に処理するが、Serverlessの別インスタンス・旧 Apps Script・スプレッドシート直接編集間の排他制御は共有されない。記録の競合を防ぐため、同じ時間帯に複数端末から同時にチェックすることや、保存中のシート行の移動・削除を避ける。特に移行確認中は旧アプリを閲覧のみとする。
- 毎週の表示は日本時間の月曜に切り替わる。既に開きっぱなしのページでは更新してから操作。旧アプリにある「読み込み時の行・チェックボックス初期化」は意図的に行わない。新アプリは明示的な操作時だけ該当記録を書き込む。
- 家族で共通の合言葉を使う設計（親・子の権限分離はない）。スマホの紛失時は合言葉を変更して再デプロイし、セッションを無効化する。古いプレビュー・デプロイURLが残る場合はアクセス制限または削除を検討。
