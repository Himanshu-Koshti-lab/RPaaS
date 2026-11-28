import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';
import { config } from '../config';
import { getAccessToken, invalidateToken } from './auth';

type RetryConfig = InternalAxiosRequestConfig & { _retried401?: boolean; _retries?: number };

export const sn = axios.create({
  baseURL: `${config.SN_INSTANCE_URL}/api`,
  timeout: config.SN_TIMEOUT_MS,
  headers: { Accept: 'application/json' },
});

sn.interceptors.request.use(async (req) => {
  req.headers.Authorization = `Bearer ${await getAccessToken()}`;
  return req;
});

sn.interceptors.response.use(undefined, async (err: AxiosError) => {
  const cfg = err.config as RetryConfig | undefined;
  const status = err.response?.status;
  if (!cfg) throw err;

  if (status === 401 && !cfg._retried401) {
    // expired / revoked token
    cfg._retried401 = true;
    invalidateToken();
    return sn(cfg);
  }
  if ((status === 429 || (status && status >= 500)) && (cfg._retries ?? 0) < 3) {
    cfg._retries = (cfg._retries ?? 0) + 1;
    const retryAfter = Number(err.response?.headers['retry-after']) || 2 ** cfg._retries;
    await new Promise((r) => setTimeout(r, retryAfter * 1000));
    return sn(cfg);
  }
  throw err;
});
