/**
 * Google ビジネスプロフィールの 1 項目を、リポジトリの JSON の内容で書き換える
 *
 * 実行: GitHub Actions「ビジネスプロフィールの更新」（gbp-update.yml）→ Run workflow（field を選ぶ）
 *   specialHours … docs/ops/gbp/special-hours.json（年末年始・祝日の休診、午前のみの日）
 *   regularHours … docs/ops/gbp/regular-hours.json（通常の診療時間）
 *   profile      … docs/ops/gbp/profile.json（説明文）
 *   serviceItems … docs/ops/gbp/services.json（サービス。一覧で丸ごと置き換わる）
 *   attributes   … docs/ops/gbp/attributes.json（要予約・支払い方法など。書いた属性だけ書き換える）
 * 書き換え前後の値をログに出す。認証は gbp-audit.js と同じ
 */
const fs = require('fs');
const { GBP_CLIENT_ID, GBP_CLIENT_SECRET, GBP_REFRESH_TOKEN, GBP_LOCATION_ID, FIELD } = process.env;
const FILES = { specialHours: 'docs/ops/gbp/special-hours.json', regularHours: 'docs/ops/gbp/regular-hours.json', attributes: 'docs/ops/gbp/attributes.json', profile: 'docs/ops/gbp/profile.json', serviceItems: 'docs/ops/gbp/services.json' };

async function main() {
  const file = FILES[FIELD];
  if (!file) throw new Error(`field は ${Object.keys(FILES).join(' / ')} のどれか: ${FIELD}`);
  const value = JSON.parse(fs.readFileSync(file, 'utf8'))[FIELD];

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: GBP_CLIENT_ID, client_secret: GBP_CLIENT_SECRET, refresh_token: GBP_REFRESH_TOKEN, grant_type: 'refresh_token' }),
  });
  if (!res.ok) throw new Error(`トークン取得に失敗: ${res.status} ${await res.text()}`);
  const t = (await res.json()).access_token;
  const call = async (url, init = {}) => {
    const r = await fetch(url, { ...init, headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' } });
    const text = await r.text();
    if (!r.ok) throw new Error(`${r.status} ${text.slice(0, 500)}`);
    return JSON.parse(text);
  };

  let id = (GBP_LOCATION_ID || '').replace(/^locations\//, '');
  if (!id) {
    const accounts = await call('https://mybusinessaccountmanagement.googleapis.com/v1/accounts');
    const list = await call(`https://mybusinessbusinessinformation.googleapis.com/v1/${accounts.accounts[0].name}/locations?readMask=name&pageSize=10`);
    id = list.locations[0].name.replace(/^locations\//, '');
  }
  const base = `https://mybusinessbusinessinformation.googleapis.com/v1/locations/${id}`;
  if (FIELD === 'attributes') {
    const before = await call(`${base}/attributes`);
    console.log('変更前:', JSON.stringify(before.attributes ?? null));
    const mask = value.map((a) => a.name).join(',');
    const after = await call(`${base}/attributes?attributeMask=${encodeURIComponent(mask)}`, { method: 'PATCH', body: JSON.stringify({ name: `locations/${id}/attributes`, attributes: value }) });
    console.log('変更後:', JSON.stringify(after.attributes ?? null));
    return;
  }
  const before = await call(`${base}?readMask=${FIELD}`);
  console.log('変更前:', JSON.stringify(before[FIELD] ?? null));
  const after = await call(`${base}?updateMask=${FIELD}`, { method: 'PATCH', body: JSON.stringify({ [FIELD]: value }) });
  console.log('変更後:', JSON.stringify(after[FIELD] ?? null));
}

main().catch((e) => { console.error(e.message); process.exit(1); });
