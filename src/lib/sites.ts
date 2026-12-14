/** Turns what a person typed or pasted (a host name or a page address) into a lowercase host name, or null if it is not one. */
export function normalizeHost(input: string): string | null {
  const text = input.trim().toLowerCase();
  if (!text) return null;
  let host: string;
  try {
    host = new URL(/^[a-z][a-z0-9+.-]*:\/\//.test(text) ? text : `https://${text}`).hostname;
  } catch {
    return null;
  }
  host = host.replace(/\.$/, '');
  const valid = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(host);
  return valid ? host : null;
}

/** The host as saved in the list: lowercase, without the trailing dot a page address can carry (`example.com.`). */
export const canonicalHost = (host: string): string => host.toLowerCase().replace(/\.$/, '');

const covers = (site: string, host: string) => host === site || host.endsWith(`.${site}`);

/**
 * The host stored when turning a site off. A leading `www.` is the site itself, so pausing
 * www.example.com also pauses example.com and news.example.com. Other labels stay (`mail.google.com`).
 * `www.com` stays `www.com`: stripping that `www.` would leave the TLD `com` and turn every .com site off.
 */
export function siteToDisable(host: string): string {
  const here = canonicalHost(host);
  const rest = here.startsWith('www.') ? here.slice(4) : here;
  return rest.includes('.') ? rest : here;
}

/** True when `host` is one of the sites, or a subdomain of one. Turning off example.com also turns it off on www.example.com. */
export function isSiteDisabled(sites: readonly string[], host: string): boolean {
  const here = canonicalHost(host);
  return sites.some((site) => covers(site, here));
}

/** The sites without any entry that keeps wordtide off at `host`: the host itself and the parent domains above it. */
export function sitesWithout(sites: readonly string[], host: string): string[] {
  const here = canonicalHost(host);
  return sites.filter((site) => !covers(site, here));
}

/**
 * The list with `host` turned off. Uses `siteToDisable`, skips the add when a parent already covers
 * it, and drops subdomain entries the new site now covers.
 */
export function sitesWith(sites: readonly string[], host: string): string[] {
  const added = siteToDisable(host);
  if (isSiteDisabled(sites, added)) return [...sites];
  return [...sites.filter((site) => !covers(added, canonicalHost(site))), added];
}
