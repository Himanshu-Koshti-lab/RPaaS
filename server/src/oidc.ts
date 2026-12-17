// "Sign in with Heimdall": OpenID Connect authorization code flow with PKCE, RPaaS as a confidential client.
// No dependencies (as in Falcon): discovery, the token request and the ID token check (RS256 against Heimdall's JWKS)
// use fetch and node:crypto.
//
// Two addresses for Heimdall: the issuer is what browsers use and what every token's "iss" says (in kind:
// http://localhost:8196, the port-forward); the back channel (discovery, token, keys) may go to another address of the
// same server (in kind: the Service, since a pod cannot reach the laptop's localhost).
import { createHash, createPublicKey, randomBytes, timingSafeEqual, verify, type KeyObject } from 'node:crypto';
import { config } from './config';

export interface Pending {
  state: string;
  nonce: string;
  verifier: string;
  expires: number;
}

export interface Claims {
  sub: string;
  email?: string;
  name?: string;
  preferred_username?: string;
  [k: string]: unknown;
}

interface Discovery {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  jwks_uri: string;
}

const LOGIN_MS = 600_000; // a sign-in must come back from Heimdall within 10 minutes
const CLOCK_SKEW_SECONDS = 60;
const random = (bytes = 32) => randomBytes(bytes).toString('base64url');

let discovery: { fetchedAt: number; doc: Discovery } | null = null;
let jwks: { fetchedAt: number; keys: Map<string, KeyObject> } | null = null;

export const heimdallEnabled = () => Boolean(config.HEIMDALL_CLIENT_SECRET);
export const redirectUri = () => `${config.APP_BASE_URL.replace(/\/+$/, '')}/api/auth/heimdall/callback`;

function backChannel(url: string): string {
  const issuer = config.HEIMDALL_ISSUER;
  const back = config.HEIMDALL_URL;
  return back && url.startsWith(issuer) ? back + url.slice(issuer.length) : url;
}

async function getJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(10_000) });
  const text = await res.text();
  let body: any = null;
  try {
    body = JSON.parse(text);
  } catch {
    body = null;
  }
  if (!res.ok) {
    const why = body?.error_description || body?.error || text.slice(0, 200);
    throw new Error(`Heimdall answered ${res.status} for ${new URL(url).pathname}: ${why}`);
  }
  return body as T;
}

/** Heimdall's discovery document, cached for an hour. */
async function metadata(): Promise<Discovery> {
  if (discovery && Date.now() - discovery.fetchedAt < 3_600_000) return discovery.doc;
  const issuer = config.HEIMDALL_ISSUER;
  const doc = await getJson<Discovery>(backChannel(`${issuer}/.well-known/openid-configuration`));
  if (doc.issuer !== issuer) throw new Error(`Heimdall's issuer is ${doc.issuer}, RPaaS expects ${issuer} (HEIMDALL_ISSUER)`);
  discovery = { fetchedAt: Date.now(), doc };
  return doc;
}

async function signingKey(kid: string): Promise<KeyObject> {
  const age = jwks ? Date.now() - jwks.fetchedAt : Infinity;
  // Refetch when the cache is an hour old, or when the kid is unknown (Heimdall may have a new key; once a minute).
  if (!jwks || age > 3_600_000 || (!jwks.keys.has(kid) && age > 60_000)) {
    const { jwks_uri } = await metadata();
    const { keys = [] } = await getJson<{ keys: any[] }>(backChannel(jwks_uri));
    const map = new Map<string, KeyObject>();
    for (const k of keys) if (k.kty === 'RSA' && (!k.use || k.use === 'sig')) map.set(k.kid, createPublicKey({ key: k, format: 'jwk' }));
    jwks = { fetchedAt: Date.now(), keys: map };
  }
  const key = jwks.keys.get(kid);
  if (!key) throw new Error('The ID token is signed with a key Heimdall does not publish');
  return key;
}

const same = (a: unknown, b: unknown) => {
  const x = Buffer.from(String(a ?? ''));
  const y = Buffer.from(String(b ?? ''));
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y);
};

/** Checks an ID token: RS256 signature by Heimdall, issuer, audience, expiry and the nonce of this sign-in. */
export async function verifyIdToken(
  idToken: unknown,
  nonce: string,
  now = Date.now() / 1000,
  keyFor: (kid: string) => Promise<KeyObject> = signingKey,
): Promise<Claims> {
  const parts = typeof idToken === 'string' ? idToken.split('.') : [];
  if (parts.length !== 3) throw new Error('Malformed ID token');
  const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
  if (header.alg !== 'RS256') throw new Error(`ID token algorithm ${header.alg} is not accepted`);
  const key = await keyFor(header.kid);
  const ok = verify('RSA-SHA256', Buffer.from(`${parts[0]}.${parts[1]}`), key, Buffer.from(parts[2], 'base64url'));
  if (!ok) throw new Error('ID token signature does not verify');
  const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  const issuer = config.HEIMDALL_ISSUER;
  const clientId = config.HEIMDALL_CLIENT_ID;
  if (claims.iss !== issuer) throw new Error(`ID token issuer ${claims.iss} is not ${issuer}`);
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!aud.includes(clientId)) throw new Error('ID token is not for RPaaS');
  if (aud.length > 1 && claims.azp !== clientId) throw new Error('ID token was issued to another app');
  if (typeof claims.exp !== 'number' || claims.exp + CLOCK_SKEW_SECONDS < now) throw new Error('ID token expired');
  if (typeof claims.iat === 'number' && claims.iat - CLOCK_SKEW_SECONDS > now) throw new Error('ID token issued in the future');
  if (!same(claims.nonce, nonce)) throw new Error('ID token nonce does not match this sign-in');
  if (typeof claims.sub !== 'string' || !claims.sub) throw new Error('ID token without sub');
  return claims as Claims;
}

/**
 * Starts a sign-in: the Heimdall URL to send the browser to, and what to keep in the browser's session until it comes
 * back (the session is in Postgres, so any replica can finish the sign-in).
 */
export async function startLogin(): Promise<{ url: string; pending: Pending }> {
  const { authorization_endpoint } = await metadata();
  const pending: Pending = { state: random(), nonce: random(), verifier: random(48), expires: Date.now() + LOGIN_MS };
  const url = new URL(authorization_endpoint);
  url.search = new URLSearchParams({
    response_type: 'code',
    client_id: config.HEIMDALL_CLIENT_ID,
    redirect_uri: redirectUri(),
    scope: 'openid profile email',
    state: pending.state,
    nonce: pending.nonce,
    code_challenge: createHash('sha256').update(pending.verifier).digest('base64url'),
    code_challenge_method: 'S256',
  }).toString();
  return { url: url.toString(), pending };
}

/** Finishes a sign-in: checks the state, exchanges the code (once) and returns the checked ID token's claims. */
export async function finishLogin(pending: Pending | undefined, state: unknown, code: unknown): Promise<Claims> {
  if (!pending || pending.expires < Date.now() || !same(pending.state, state)) {
    throw new Error('This sign-in expired or was already used: start again');
  }
  if (typeof code !== 'string' || !code) throw new Error('Heimdall sent no authorization code');
  const { token_endpoint } = await metadata();
  const basic = Buffer.from(
    `${encodeURIComponent(config.HEIMDALL_CLIENT_ID)}:${encodeURIComponent(config.HEIMDALL_CLIENT_SECRET!)}`,
  ).toString('base64');
  const tokens = await getJson<{ id_token: string }>(backChannel(token_endpoint), {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: `Basic ${basic}` },
    body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirectUri(), code_verifier: pending.verifier }),
  });
  return verifyIdToken(tokens.id_token, pending.nonce);
}

/**
 * Who may sign in with Heimdall, by account id (sub): RPAAS_HEIMDALL_USERS is a comma-separated list of
 * "sub" or "sub=email". RPaaS users are ServiceNow users (they raise and approve RFCs), so the email is the ServiceNow
 * user to sign in as; without one, the Heimdall account's own email is used. Accounts not listed are refused.
 */
export function serviceNowEmailFor(claims: Claims): string | null | undefined {
  for (const entry of (config.RPAAS_HEIMDALL_USERS ?? '').split(',')) {
    const [sub, email] = entry.split('=').map((s) => s.trim());
    if (sub && sub === claims.sub) return email || (typeof claims.email === 'string' ? claims.email : null);
  }
  return undefined; // not listed
}
