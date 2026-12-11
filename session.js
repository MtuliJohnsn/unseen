// Server-side session primitives. Not exposed as a public endpoint yet.
const enc = new TextEncoder();
const hex = b => Array.from(new Uint8Array(b), x => x.toString(16).padStart(2, '0')).join('');

async function key(secret) {
  if (typeof secret !== 'string' || secret.length < 32) {
    throw new Error('Session secret missing or too short');
  }
  return crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

export async function issueSession(secret) {
  const payload = crypto.randomUUID() + '.' + (Math.floor(Date.now() / 1000) + 3600);
  const signature = hex(await crypto.subtle.sign('HMAC', await key(secret), enc.encode(payload)));
  return payload + '.' + signature;
}

export async function verifySession(token, secret) {
  if (typeof token !== 'string' || token.length > 160) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [id, expiry, sig] = parts;
  if (
    !/^[0-9a-f-]{36}$/.test(id) ||
    !/^\d{10}$/.test(expiry) ||
    !/^[0-9a-f]{64}$/.test(sig) ||
    Number(expiry) <= Date.now() / 1000
  ) {
    return null;
  }
  const bytes = Uint8Array.from(sig.match(/../g), x => parseInt(x, 16));
  return (await crypto.subtle.verify('HMAC', await key(secret), bytes, enc.encode(id + '.' + expiry))) ? id : null;
}
