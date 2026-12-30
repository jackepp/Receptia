// Supabase Edge Function "import-recipe": hämtar en receptsida och returnerar bara dess
// strukturerade data (JSON-LD). Behövs eftersom webbläsaren inte får läsa andra sajter direkt.
// Används också av utvecklingsservern i lokalt läge (se vite.config.ts).

const MAX_BYTES = 4_000_000;

export function checkUrl(input: unknown): URL {
  let url: URL;
  try {
    url = new URL(String(input));
  } catch {
    throw new Error('Länken är inte en giltig webbadress.');
  }
  const host = url.hostname;
  // Bara vanliga publika webbplatser: inga IP-adresser, interna namn, portar eller inloggningar
  const ok = /^https?:$/.test(url.protocol) && !url.port && !url.username && !url.password
    && /\.[a-z][a-z0-9-]*$/i.test(host) && !/\.(local|localhost|internal|lan|home|arpa)$/i.test(host);
  if (!ok) throw new Error('Länken måste gå till en vanlig webbsida.');
  return url;
}

export function extractJsonLd(html: string): string[] {
  const re = /<script\b[^>]*type\s*=\s*["']?application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi;
  return [...html.matchAll(re)].map((m) => m[1].trim());
}

async function readLimited(res: Response): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) return '';
  const decoder = new TextDecoder(/charset=["']?([\w-]+)/i.exec(res.headers.get('content-type') ?? '')?.[1] ?? 'utf-8');
  let text = '', size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.length;
    if (size > MAX_BYTES) {
      await reader.cancel();
      throw new Error('Sidan är för stor.');
    }
    text += decoder.decode(value, { stream: true });
  }
}

export async function fetchJsonLd(input: unknown): Promise<{ url: string; blocks: string[] }> {
  let url = checkUrl(input);
  const signal = AbortSignal.timeout(12_000);
  for (let hop = 0; hop < 5; hop++) {
    const res = await fetch(url, {
      redirect: 'manual', signal,
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; RecipeImporter/1.0)', Accept: 'text/html' },
    });
    const next = res.headers.get('location');
    if (res.status >= 300 && res.status < 400 && next) {
      await res.body?.cancel();
      url = checkUrl(new URL(next, url));
      continue;
    }
    if (!res.ok) {
      await res.body?.cancel();
      throw new Error(`Sidan gick inte att hämta (svar ${res.status}).`);
    }
    return { url: url.href, blocks: extractJsonLd(await readLimited(res)) };
  }
  throw new Error('Länken skickar vidare för många gånger.');
}

interface DenoLike { serve(h: (r: Request) => Promise<Response>): void; env: { get(k: string): string | undefined } }
const deno = (globalThis as unknown as { Deno?: DenoLike }).Deno;

deno?.serve(async (req) => {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Content-Type': 'application/json',
  };
  const send = (body: unknown) => new Response(JSON.stringify(body), { headers });
  if (req.method === 'OPTIONS') return new Response('ok', { headers });
  try {
    // Bara inloggade användare: låt Supabase Auth kontrollera inloggningen
    const user = await fetch(`${deno.env.get('SUPABASE_URL')}/auth/v1/user`, {
      headers: { Authorization: req.headers.get('authorization') ?? '', apikey: req.headers.get('apikey') ?? '' },
    });
    if (!user.ok) return new Response(JSON.stringify({ error: 'Du behöver logga in.' }), { status: 401, headers });
    return send(await fetchJsonLd((await req.json()).url));
  } catch (e) {
    return send({ error: e instanceof Error ? e.message : String(e) });
  }
});
