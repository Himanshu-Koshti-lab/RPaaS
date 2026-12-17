import { describe, expect, it } from 'vitest';
import { generateKeyPairSync, sign } from 'node:crypto';
import { serviceNowEmailFor, verifyIdToken } from '../src/oidc';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
const now = Math.floor(Date.now() / 1000);
function token(claims: object, alg = 'RS256') {
  const head = `${b64({ alg, kid: 'k1' })}.${b64(claims)}`;
  return `${head}.${sign('RSA-SHA256', Buffer.from(head), privateKey).toString('base64url')}`;
}
const good = { iss: 'http://heimdall.test', aud: 'rpaas', sub: 'sub-own', nonce: 'n1', exp: now + 300, iat: now };
const key = async () => publicKey;

describe('Sign in with Heimdall', () => {
  it('maps listed accounts to a ServiceNow email and refuses the rest', () => {
    expect(serviceNowEmailFor({ sub: 'sub-mapped', email: 'rhea@heimdall' })).toBe('abel.tuter@example.com');
    expect(serviceNowEmailFor({ sub: 'sub-own', email: 'beth.anglin@example.com' })).toBe('beth.anglin@example.com');
    expect(serviceNowEmailFor({ sub: 'sub-own' })).toBeNull(); // listed, but no email to find a ServiceNow user by
    expect(serviceNowEmailFor({ sub: 'someone-else', email: 'x@y.z' })).toBeUndefined();
  });

  it('accepts a good ID token', async () => {
    await expect(verifyIdToken(token(good), 'n1', now, key)).resolves.toMatchObject({ sub: 'sub-own' });
  });

  it.each([
    ['another issuer', { ...good, iss: 'http://evil.test' }, 'n1'],
    ['another audience', { ...good, aud: 'falcon' }, 'n1'],
    ['an expired token', { ...good, exp: now - 3600 }, 'n1'],
    ['another sign-in\'s nonce', good, 'n2'],
  ])('refuses %s', async (_what, claims, nonce) => {
    await expect(verifyIdToken(token(claims), nonce, now, key)).rejects.toThrow();
  });

  it('refuses a token signed with another key or algorithm', async () => {
    const other = generateKeyPairSync('rsa', { modulusLength: 2048 }).publicKey;
    await expect(verifyIdToken(token(good), 'n1', now, async () => other)).rejects.toThrow('signature');
    await expect(verifyIdToken(token(good, 'none'), 'n1', now, key)).rejects.toThrow('algorithm');
  });
});
