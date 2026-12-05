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
