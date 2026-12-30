/** Bygget som visas. Sätts av vite.config.ts, som också lägger samma uppgifter i version.json på sidan. */
export interface Version { commit: string; time: string }
declare const __VERSION__: Version;
export const VERSION: Version = __VERSION__;

export const isNewer = (published: Version, shown: Version): boolean =>
  published.commit !== shown.commit && Date.parse(published.time) > Date.parse(shown.time);

export const versionLabel = (v: Version): string =>
  `${new Date(v.time).toLocaleString('sv-SE', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })} (${v.commit})`;

/** Versionen som ligger på webbplatsen just nu, förbi alla cachar. */
export async function publishedVersion(): Promise<Version> {
  const res = await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`version.json: ${res.status}`);
  const v = await res.json() as Partial<Version>;
  if (typeof v.commit !== 'string' || Number.isNaN(Date.parse(v.time ?? ''))) throw new Error('version.json: fel innehåll');
  return v as Version;
}

/** Laddar om till den publicerade versionen. Den unika adressen gör att en sparad gammal sida inte kan visas igen. */
export async function loadVersion(v: Version): Promise<void> {
  await fetch(location.pathname, { cache: 'reload' }).catch(() => undefined);
  const url = new URL(location.href);
  url.searchParams.set('v', v.commit);
  location.replace(url);
  if (url.href === location.href) location.reload();
}

/** Tar bort ?v= igen, så att bokmärken och delade länkar blir rena. */
export function cleanAddress(): void {
  const url = new URL(location.href);
  if (!url.searchParams.has('v')) return;
  url.searchParams.delete('v');
  history.replaceState(history.state, '', url);
}
