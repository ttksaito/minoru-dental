# 運用タスクの資料置き場

Google カレンダーに登録した定期タスクには、Claude Code に貼り付けるプロンプトが書いてあります。
プロンプトはこのフォルダのファイルを指しているので、Claude はまずそのファイルを読んでから作業します。

| 日付 | ファイル | 内容 |
|---|---|---|
| 2026-11-15 | `2026-11-15-ga4-key-events.md` | GA4 キーイベント登録の仕上げ → Google 広告へのインポート |
| 2026-11-20 | `2026-11-20-auto-blog-data-check.md` | ブログ自動作成がダッシュボードの全データを使えたかの確認（11/17 の読み違えの対策の効果） |
| 2026-12-05 | `2026-12-05-top-page-seo-check.md` | トップページ見直しの効果確認（「東松山 歯医者」の順位） |
| 2026-12-05 | `2026-12-05-google-ads-check.md` | Google 広告の配信範囲 10 km・リンク先サイト化の効果確認 |
| 2026-12-26 | `2026-12-26-services-seo-check.md` | 診療内容の見出しに地名・症状語を足した効果確認 |
| 2027-01-09 | `2027-01-09-google-ads-check.md` | Google 広告（スマート アシスト継続）の再確認。同日に `2026-12-26-services-seo-check.md` の再確認も |

## 日付に紐づかない手順書

| ファイル | 内容 |
|---|---|
| `blog-workflow.md` | ブログ記事の書き方・チェックリスト（自動作成でも人が書くときでも共通） |
| `../aieo-seo/topics.md` | ブログのテーマ一覧（2026-10 作成。AI のネタ選びの材料） |
| `auto-blog.md` | ブログ記事の自動作成パイプライン（3 日ごとに AI が下書き → 確認メール → 人間は GitHub で公開） |
| `line-review-request.md` | 公式 LINE からクチコミを依頼するフロー（設計中。再開用プロンプトあり） |
| `edit-draft.md` | 下書きの修正（PR コメントに日本語で指示 → AI が直して push、修正版メール再送） |
| `gbp-oauth-setup.md` | ビジネスプロフィール（Google マップ）のデータ取得を運営者アカウントの OAuth に切り替える手順（サービスアカウントでは招待を承諾できないため） |

## 共通の前提

- 集客ダッシュボード: https://www.minoru-dental.jp/dashboard/ （パスワードは GitHub Secrets の `DASHBOARD_PASSWORD`）
- Claude が数値を読むときは、最新を取り込んでから復号する:
  ```bash
  git pull
  DASHBOARD_PASSWORD='パスワード' node scripts/decrypt-dashboard-data.js
  ```
  復号結果は `dashboard/data.json`（git 管理外）に出る。要点はコマンドの出力にも表示される
- ダッシュボードのデータは毎朝 5〜6 時 JST に更新（Vercel Cron → GitHub Actions。GitHub の定期実行だけだと 8〜12 時にずれ込むため）。手動更新は GitHub Actions「集客ダッシュボードの更新」→ Run workflow（`gh workflow run update-dashboard.yml`）
- 優先順位の全体像は `TODO.md` の先頭セクション
- 確認日の目的・当日の流れ・判定材料はダッシュボードの「確認予定」ページに出る。定義は `dashboard/checks.json`（確認日を追加するときはここに 1 件足す。判定の計算は `dashboard/index.html` の renderChecks）
- サイトに手を入れたら `dashboard/changes.json` に 1 行足す（日付・kind・内容）。ダッシュボードの平均掲載順位グラフの縦線になり、改修と順位の変化を見比べられる
