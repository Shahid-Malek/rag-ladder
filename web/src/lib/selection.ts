export const levelSlugs = ['naive', 'intermediate', 'advanced'] as const;
export function readSelection(search: string): string[] {
  const levels = new URLSearchParams(search).get('levels');
  if (levels === null) return [...levelSlugs];
  const requested = new Set(levels.split(','));
  return levelSlugs.filter((slug) => requested.has(slug));
}
export function selectionUrl(href: string, selected: string[]) {
  const url = new URL(href);
  const ordered = levelSlugs.filter((slug) => selected.includes(slug));
  // An empty value keeps "nothing selected" distinct from the default on reload.
  url.searchParams.set('levels', ordered.join(','));
  return url;
}
