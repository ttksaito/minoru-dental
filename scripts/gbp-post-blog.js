/**
 * 公開したブログ記事を Google ビジネスプロフィールの「投稿」に出す
 *
 * 実行: GitHub Actions「ブログをビジネスプロフィールに投稿」（gbp-post-blog.yml）
 *   ブログの自動ビルドが成功したあとに自動で動く。手動実行で dry_run（投稿せず内容だけ出す）も選べる
 * 投稿済みの記録: docs/ops/gbp/posted-blog.json（ここにない記事を投稿し、記録して push する）
 * 投稿の本文に電話番号を入れると Google に拒否されるので、取り除いてから送る
 */
const fs = require('fs');
const path = require('path');
const { GBP_CLIENT_ID, GBP_CLIENT_SECRET, GBP_REFRESH_TOKEN, GBP_LOCATION_ID, DRY_RUN } = process.env;
const SITE = 'https://www.minoru-dental.jp';
const STATE = 'docs/ops/gbp/posted-blog.json';
const BLOG_DIR = 'content/blog';

function frontmatter(file) {
  const m = fs.readFileSync(file, 'utf8').match(/^---\n([\s\S]*?)\n---/);
  const fm = {};
  for (const line of (m ? m[1] : '').split('\n')) {
    const i = line.indexOf(':');
    if (i > 0) fm[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return fm;
}

const stripPhone = (s) => s.replace(/0\d{1,4}-\d{1,4}-\d{3,4}/g, '').replace(/[ \t]+\n/g, '\n');

function postBody(fm, url) {
  const summary = `【ブログを更新しました】\n${fm.title}\n\n${fm.summary || ''}\n\n記事は「詳細」からご覧いただけます。`;
  return {
    languageCode: 'ja',
    topicType: 'STANDARD',
    summary: stripPhone(summary).slice(0, 1500),
    callToAction: { actionType: 'LEARN_MORE', url },
  };
}

// 本番に記事が出るまで待つ（ビルド直後はデプロイが終わっていないことがある）
async function waitLive(url, minutes = 10) {
  for (let i = 0; i < minutes * 2; i++) {
    const res = await fetch(url, { method: 'HEAD' }).catch(() => null);
    if (res?.ok) return true;
    await new Promise((r) => setTimeout(r, 30000));
  }
  return false;
}

async function main() {
  const state = JSON.parse(fs.readFileSync(STATE, 'utf8'));
  const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const targets = fs.readdirSync(BLOG_DIR)
    .filter((f) => f.endsWith('.md'))
    .map((f) => ({ slug: path.basename(f, '.md'), fm: frontmatter(path.join(BLOG_DIR, f)) }))
    .filter((p) => !state.posted[p.slug] && (!p.fm.date || p.fm.date <= today));
  if (targets.length === 0) return console.log('未投稿の記事はありません');

  let t, parent;
  if (!DRY_RUN) {
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: GBP_CLIENT_ID, client_secret: GBP_CLIENT_SECRET, refresh_token: GBP_REFRESH_TOKEN, grant_type: 'refresh_token' }),
    });
    if (!res.ok) throw new Error(`トークン取得に失敗: ${res.status} ${await res.text()}`);
    t = (await res.json()).access_token;
  }
  const call = async (url, init = {}) => {
    const r = await fetch(url, { ...init, headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' } });
    const text = await r.text();
    if (!r.ok) throw new Error(`${r.status} ${text.slice(0, 500)}`);
    return JSON.parse(text);
  };
  if (!DRY_RUN) {
    const account = (await call('https://mybusinessaccountmanagement.googleapis.com/v1/accounts')).accounts[0].name;
    let id = (GBP_LOCATION_ID || '').replace(/^locations\//, '');
    if (!id) id = (await call(`https://mybusinessbusinessinformation.googleapis.com/v1/${account}/locations?readMask=name&pageSize=10`)).locations[0].name.replace(/^locations\//, '');
    parent = `https://mybusiness.googleapis.com/v4/${account}/locations/${id}/localPosts`;
  }

  let failed = 0;
  for (const { slug, fm } of targets) {
    const url = `${SITE}/blog/${slug}/`;
    const body = postBody(fm, url);
    const image = fm.image ? `${SITE}${fm.image}` : null;
    console.log(`--- ${slug}\n${body.summary}\nリンク: ${url}\n画像: ${image || 'なし'}`);
    if (DRY_RUN) continue;
    if (!(await waitLive(url))) { console.log(`記事がまだ公開されていないので次回に回します: ${url}`); continue; }
    let post;
    try {
      const withImage = image && (await fetch(image, { method: 'HEAD' }).catch(() => null))?.ok;
      post = await call(parent, { method: 'POST', body: JSON.stringify(withImage ? { ...body, media: [{ mediaFormat: 'PHOTO', sourceUrl: image }] } : body) });
    } catch (e) {
      console.log(`画像つきで失敗したので画像なしで再送します: ${e.message}`);
      try { post = await call(parent, { method: 'POST', body: JSON.stringify(body) }); } catch (e2) { console.error(`投稿に失敗: ${e2.message}`); failed++; continue; }
    }
    console.log(`投稿しました: ${post.searchUrl || post.name}（状態 ${post.state}）`);
    state.posted[slug] = today;
  }
  if (!DRY_RUN) fs.writeFileSync(STATE, JSON.stringify(state, null, 2) + '\n');
  if (failed) process.exit(1);
}

main().catch((e) => { console.error(e.message); process.exit(1); });
