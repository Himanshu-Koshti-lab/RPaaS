import axios from 'axios';
import { config } from '../config';

let cached: { token: string; expiresAt: number } | null = null;
let inflight: Promise<string> | null = null;

export async function getAccessToken(): Promise<string> {
  if (cached && Date.now() < cached.expiresAt - 60_000) return cached.token;
  if (inflight) return inflight; // de-duplicate concurrent refreshes

  inflight = (async () => {
    const body = new URLSearchParams({
      grant_type: config.SN_GRANT_TYPE,
      client_id: config.SN_CLIENT_ID,
      client_secret: config.SN_CLIENT_SECRET,
    });
    if (config.SN_GRANT_TYPE === 'password') {
      body.set('username', config.SN_USERNAME ?? '');
      body.set('password', config.SN_PASSWORD ?? '');
    }
    const { data } = await axios.post(`${config.SN_INSTANCE_URL}/oauth_token.do`, body, {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      timeout: config.SN_TIMEOUT_MS,
    });
    cached = { token: data.access_token, expiresAt: Date.now() + Number(data.expires_in) * 1000 };
    return cached.token;
  })().finally(() => (inflight = null));

  return inflight;
}

export function invalidateToken() {
  cached = null;
}
