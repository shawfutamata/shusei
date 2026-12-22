/** 案件のキーワード検索。タイトル・本文・業種・エリア・投稿者名を見る。 */
export function matchesRequestKeyword(item: {
  title: string;
  description: string;
  area?: string;
  industryTags?: readonly string[];
  keywords?: readonly string[];
  authorName?: string;
  authorCompany?: string;
  authorBusinessArea?: string;
}, keyword: string) {
  const needle = keyword.trim().normalize('NFKC').toLowerCase();
  if (!needle) return true;
  const haystack = [
    item.title, item.description, item.area ?? '', item.authorName ?? '',
    item.authorCompany ?? '', item.authorBusinessArea ?? '', ...(item.industryTags ?? []), ...(item.keywords ?? []),
  ].join('\n').normalize('NFKC').toLowerCase();
  return haystack.includes(needle);
}
