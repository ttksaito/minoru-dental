/**
 * Google ビジネスプロフィールの登録内容を読み取り、未入力の項目を一覧にする（読み取り専用・変更はしない）
 *
 * 実行: GitHub Actions「ビジネスプロフィールの点検」（gbp-audit.yml）→ Run workflow
 * 認証: GBP_CLIENT_ID / GBP_CLIENT_SECRET / GBP_REFRESH_TOKEN（docs/ops/gbp-oauth-setup.md）
 * 出力はログに出る（公開リポジトリのログなので、公開済みのプロフィール情報だけを出す）
 */
const { GBP_CLIENT_ID, GBP_CLIENT_SECRET, GBP_REFRESH_TOKEN, GBP_LOCATION_ID } = process.env;

async function token() {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: GBP_CLIENT_ID, client_secret: GBP_CLIENT_SECRET, refresh_token: GBP_REFRESH_TOKEN, grant_type: 'refresh_token' }),
  });
  if (!res.ok) throw new Error(`トークン取得に失敗: ${res.status} ${await res.text()}`);
  return (await res.json()).access_token;
}

async function main() {
  const t = await token();
  const get = async (url) => {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${t}` } });
    const text = await res.text();
    if (!res.ok) return { error: `${res.status} ${text.slice(0, 300)}` };
    return JSON.parse(text);
  };

  const accounts = await get('https://mybusinessaccountmanagement.googleapis.com/v1/accounts');
  const account = accounts.accounts?.[0]?.name;
  let id = (GBP_LOCATION_ID || '').replace(/^locations\//, '');
  if (!id && account) {
    const list = await get(`https://mybusinessbusinessinformation.googleapis.com/v1/${account}/locations?readMask=name,title&pageSize=10`);
    id = (list.locations?.[0]?.name || '').replace(/^locations\//, '');
  }
  if (!id) throw new Error(`ロケーションが見つからない: ${JSON.stringify(accounts).slice(0, 300)}`);
  const readMask = 'name,title,categories,storefrontAddress,phoneNumbers,websiteUri,regularHours,specialHours,moreHours,serviceArea,profile,openInfo,metadata,serviceItems,labels';
  const loc = await get(`https://mybusinessbusinessinformation.googleapis.com/v1/locations/${id}?readMask=${readMask}`);
  if (loc.error) throw new Error(`ロケーション取得に失敗: ${loc.error}`);
  const attrs = await get(`https://mybusinessbusinessinformation.googleapis.com/v1/locations/${id}/attributes`);
  const cat = loc.categories?.primaryCategory?.name;
  const avail = cat ? await get(`https://mybusinessbusinessinformation.googleapis.com/v1/attributes?parent=locations/${id}&pageSize=200`) : {};
  const media = account ? await get(`https://mybusiness.googleapis.com/v4/${account}/locations/${id}/media?pageSize=100`) : { error: 'アカウントなし' };
  const reviews = account ? await get(`https://mybusiness.googleapis.com/v4/${account}/locations/${id}/reviews?pageSize=50`) : { error: 'アカウントなし' };
  const posts = account ? await get(`https://mybusiness.googleapis.com/v4/${account}/locations/${id}/localPosts?pageSize=20`) : { error: 'アカウントなし' };

  const out = {
    title: loc.title,
    primaryCategory: loc.categories?.primaryCategory?.displayName,
    additionalCategories: (loc.categories?.additionalCategories || []).map((c) => c.displayName),
    description: loc.profile?.description || null,
    descriptionLength: (loc.profile?.description || '').length,
    websiteUri: loc.websiteUri,
    phone: loc.phoneNumbers?.primaryPhone,
    address: loc.storefrontAddress,
    regularHours: loc.regularHours,
    specialHours: loc.specialHours || null,
    moreHours: loc.moreHours || null,
    openingDate: loc.openInfo?.openingDate || null,
    serviceItems: (loc.serviceItems || []).map((s) => s.structuredServiceItem?.serviceTypeId || s.freeFormServiceItem?.label?.displayName),
    placeId: loc.metadata?.placeId,
    mapsUri: loc.metadata?.mapsUri,
    newReviewUri: loc.metadata?.newReviewUri,
    attributesSet: attrs.error ? attrs.error : (attrs.attributes || []).map((a) => `${a.name.split('/').pop()}=${JSON.stringify(a.values ?? a.repeatedEnumValue ?? a.uriValues)}`),
    attributesAvailable: avail.error ? avail.error : (avail.attributeMetadata || []).map((m) => `${m.parent}（${m.displayName}）`),
    media: media.error ? media.error : { total: media.totalMediaItemCount ?? (media.mediaItems || []).length, byCategory: (media.mediaItems || []).reduce((a, m) => ((a[m.locationAssociation?.category || 'その他'] = (a[m.locationAssociation?.category || 'その他'] || 0) + 1), a), {}) },
    reviews: reviews.error ? reviews.error : { total: reviews.totalReviewCount, average: reviews.averageRating, unanswered: (reviews.reviews || []).filter((r) => !r.reviewReply).length, list: (reviews.reviews || []).map((r) => ({ id: r.reviewId, date: r.createTime?.slice(0, 10), star: r.starRating, replied: !!r.reviewReply, comment: r.comment || null })) },
    posts: posts.error ? posts.error : (posts.localPosts || []).map((p) => ({ date: p.createTime?.slice(0, 10), type: p.topicType, state: p.state, text: (p.summary || '').slice(0, 40) })),
  };
  // カテゴリで選べるサービスと、追加カテゴリの候補（歯科関連）
  if (cat) {
    const full = await get(`https://mybusinessbusinessinformation.googleapis.com/v1/categories:batchGet?names=${cat}&languageCode=ja&regionCode=JP&view=FULL`);
    out.serviceTypesAvailable = full.error ? full.error : (full.categories?.[0]?.serviceTypes || []).map((x) => `${x.serviceTypeId}（${x.displayName}）`);
  }
  const cands = [];
  for (const q of ['歯', '口腔', '矯正', 'インプラント']) {
    const r = await get(`https://mybusinessbusinessinformation.googleapis.com/v1/categories?regionCode=JP&languageCode=ja&view=BASIC&pageSize=50&filter=${encodeURIComponent(`displayName=${q}`)}`);
    if (r.error) cands.push(r.error); else for (const c of r.categories || []) cands.push(`${c.name}（${c.displayName}）`);
  }
  out.categoryCandidates = [...new Set(cands)];
  console.log(JSON.stringify(out, null, 2));
}

main().catch((e) => { console.error(e.message); process.exit(1); });
