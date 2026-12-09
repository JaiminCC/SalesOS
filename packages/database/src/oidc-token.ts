import { createHmac, timingSafeEqual } from 'node:crypto';

export type OidcClaims = {
  iss: string;
  aud: string;
  sub: string;
  nonce: string;
  exp: number;
  email?: string;
  email_verified?: boolean;
};

export function signLocalOidc(claims: OidcClaims, secret: string): string {
  const header = base64Url(Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
  const body = base64Url(Buffer.from(JSON.stringify(claims)));
  const signature = base64Url(createHmac('sha256', secret).update(`${header}.${body}`).digest());
  return `${header}.${body}.${signature}`;
}

export function verifyLocalOidc(token: string, secret: string, expected: { issuer: string; audience: string; nonce: string; now?: number }): OidcClaims {
  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('OIDC_TOKEN_MALFORMED');
  const [header, body, signature] = parts as [string, string, string];
  const expectedSignature = base64Url(createHmac('sha256', secret).update(`${header}.${body}`).digest());
  const left = Buffer.from(signature);
  const right = Buffer.from(expectedSignature);
  if (left.length !== right.length || !timingSafeEqual(left, right)) throw new Error('OIDC_SIGNATURE_INVALID');
  const decodedHeader = JSON.parse(Buffer.from(header, 'base64url').toString('utf8')) as { alg?: string };
  if (decodedHeader.alg !== 'HS256') throw new Error('OIDC_ALGORITHM_REJECTED');
  const claims = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as OidcClaims;
  const now = expected.now ?? Math.floor(Date.now() / 1000);
  if (claims.iss !== expected.issuer) throw new Error('OIDC_ISSUER_MISMATCH');
  if (claims.aud !== expected.audience) throw new Error('OIDC_AUDIENCE_MISMATCH');
  if (claims.nonce !== expected.nonce) throw new Error('OIDC_NONCE_MISMATCH');
  if (!Number.isFinite(claims.exp) || claims.exp < now - 60) throw new Error('OIDC_TOKEN_EXPIRED');
  if (claims.email_verified !== true) throw new Error('OIDC_EMAIL_UNVERIFIED');
  if (!claims.sub) throw new Error('OIDC_SUBJECT_MISSING');
  return claims;
}

export function sandboxSignature(body: string, secret: string): string {
  return createHmac('sha256', secret).update(body).digest('hex');
}

export function sandboxSignatureValid(body: string, signature: string, secret: string): boolean {
  const expected = sandboxSignature(body, secret);
  const left = Buffer.from(signature);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}

function base64Url(value: Buffer): string {
  return value.toString('base64url');
}
