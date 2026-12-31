// The site's guides: English at /guides/, Japanese at /ja/guides/.
const SITE = 'https://smabo-smartphone-robot.github.io';

/** The address of a site guide (a path under /guides/) in the page's language. */
export function guideUrl(guide: string, lang: string): string {
  return `${SITE}${lang === 'ja' ? '/ja' : ''}/guides/${guide}/`;
}
