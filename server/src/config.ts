import { z } from 'zod';

const schema = z.object({
  PORT: z.coerce.number().default(4000),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  SESSION_SECRET: z.string().min(8),
  APP_BASE_URL: z.string().url().default('http://localhost:5173'),
  SN_INSTANCE_URL: z.string().url().transform((u) => u.replace(/\/$/, '')),
  SN_CLIENT_ID: z.string().min(1),
  SN_CLIENT_SECRET: z.string().min(1),
  SN_GRANT_TYPE: z.enum(['client_credentials', 'password']).default('client_credentials'),
  SN_USERNAME: z.string().optional(),
  SN_PASSWORD: z.string().optional(),
  SN_WEBHOOK_SECRET: z.string().min(8),
  SN_TIMEOUT_MS: z.coerce.number().default(15000),
  DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\//, 'expected postgres://user:pass@host:port/db'),
  // Session cookie "Secure" flag. Default: on in production. "auto" follows the request (X-Forwarded-Proto behind a proxy),
  // "false" allows plain-HTTP sign-in, e.g. through kubectl port-forward or a local container.
  COOKIE_SECURE: z.enum(['true', 'false', 'auto']).optional(),
  // Sign in with Heimdall (OpenID Connect), next to the email sign-in: on when the client secret is set (docs/heimdall.md).
  // The issuer is Heimdall as browsers see it; HEIMDALL_URL is where RPaaS reaches it (kind: the Service). Blank = issuer.
  HEIMDALL_ISSUER: z.string().url().default('http://localhost:8196').transform((u) => u.replace(/\/+$/, '')),
  HEIMDALL_URL: z.string().optional().transform((u) => (u ? u.replace(/\/+$/, '') : '')),
  HEIMDALL_CLIENT_ID: z.string().default('rpaas'),
  HEIMDALL_CLIENT_SECRET: z.string().optional(),
  // Who may sign in with Heimdall: "sub" or "sub=servicenow-email", comma-separated (see oidc.ts serviceNowEmailFor).
  RPAAS_HEIMDALL_USERS: z.string().optional(),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}
export const config = {
  ...parsed.data,
  COOKIE_SECURE: ({ true: true, false: false, auto: 'auto' } as const)[parsed.data.COOKIE_SECURE ?? (parsed.data.NODE_ENV === 'production' ? 'true' : 'false')],
};
