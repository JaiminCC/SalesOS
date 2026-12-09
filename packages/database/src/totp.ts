import { createHmac, randomBytes } from 'node:crypto';

const STEP_SECONDS = 30;

export function generateTotpSecret(): Buffer {
  return randomBytes(20);
}

export function totpCode(secret: Buffer, at = Date.now()): string {
  const counter = Math.floor(at / 1000 / STEP_SECONDS);
  const counterBytes = Buffer.alloc(8);
  counterBytes.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac('sha1', secret).update(counterBytes).digest();
  const offset = digest[digest.length - 1]! & 0x0f;
  const binary = ((digest[offset]! & 0x7f) << 24)
    | (digest[offset + 1]! << 16)
    | (digest[offset + 2]! << 8)
    | digest[offset + 3]!;
  return String(binary % 1_000_000).padStart(6, '0');
}

export function verifyTotp(secret: Buffer, code: string, lastAcceptedStep: bigint | null, at = Date.now()): { ok: boolean; step: bigint } {
  const current = BigInt(Math.floor(at / 1000 / STEP_SECONDS));
  if (!/^\d{6}$/.test(code)) return { ok: false, step: current };
  for (const delta of [-1, 0, 1]) {
    const step = current + BigInt(delta);
    if (lastAcceptedStep !== null && step <= lastAcceptedStep) continue;
    if (step < 0n) continue;
    if (totpCode(secret, Number(step) * STEP_SECONDS * 1000) === code) return { ok: true, step };
  }
  return { ok: false, step: current };
}

export function otpauthUri(secret: Buffer, account: string, issuer = 'SalesOS'): string {
  const label = encodeURIComponent(`${issuer}:${account}`);
  const params = new URLSearchParams({ secret: secret.toString('base64url'), issuer, algorithm: 'SHA1', digits: '6', period: '30' });
  return `otpauth://totp/${label}?${params.toString()}`;
}
