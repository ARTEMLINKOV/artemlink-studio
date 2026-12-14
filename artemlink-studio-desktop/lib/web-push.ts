import crypto from 'node:crypto';

type Subscription = { endpoint: string; p256dh: string; auth: string };
type VapidKeys = { publicKey: string; privateKey: string };

const b64url = (value: Buffer | Uint8Array) => Buffer.from(value).toString('base64url');
const decode = (value: string) => Buffer.from(value, 'base64url');

function allowedPushEndpoint(endpoint: string) {
  try {
    const url = new URL(endpoint);
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return false;
    const host = url.hostname.toLowerCase();
    return ['.fcm.googleapis.com','.push.apple.com','.push.services.mozilla.com','.notify.windows.com'].some(suffix => host.endsWith(suffix));
  } catch { return false; }
}

function vapidToken(endpoint: string, keys: VapidKeys) {
  const url = new URL(endpoint);
  const publicBytes = decode(keys.publicKey);
  const privateBytes = Buffer.from(keys.privateKey, 'hex');
  if (publicBytes.length !== 65 || privateBytes.length !== 32) throw new Error('Некорректная пара VAPID-ключей.');
  const jwk = {
    kty: 'EC', crv: 'P-256',
    x: b64url(publicBytes.subarray(1, 33)),
    y: b64url(publicBytes.subarray(33, 65)),
    d: b64url(privateBytes),
  };
  const privateKey = crypto.createPrivateKey({ key: jwk, format: 'jwk' });
  const header = b64url(Buffer.from(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = b64url(Buffer.from(JSON.stringify({
    aud: url.origin,
    exp: Math.floor(Date.now() / 1000) + 12 * 60 * 60,
    sub: 'https://artemlink.com/',
  })));
  const unsigned = header + '.' + claims;
  const signature = crypto.sign('sha256', Buffer.from(unsigned), { key: privateKey, dsaEncoding: 'ieee-p1363' });
  return unsigned + '.' + b64url(signature);
}

function encryptPayload(payload: Buffer, p256dh: string, auth: string) {
  const clientPublic = decode(p256dh);
  const authSecret = decode(auth);
  if (clientPublic.length !== 65 || authSecret.length !== 16) throw new Error('Некорректные ключи push-подписки.');
  const receiver = crypto.createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: b64url(clientPublic.subarray(1,33)), y: b64url(clientPublic.subarray(33,65)) }, format: 'jwk' });
  const receiverJwk = receiver.export({ format: 'jwk' });
  const ecdh = crypto.createECDH('prime256v1');
  ecdh.generateKeys();
  const serverPublic = ecdh.getPublicKey();
  const sharedSecret = ecdh.computeSecret(clientPublic);
  const keyInfo = Buffer.concat([Buffer.from('WebPush: info\0'), clientPublic, serverPublic]);
  const ikm = Buffer.from(crypto.hkdfSync('sha256', sharedSecret, authSecret, keyInfo, 32));
  const salt = crypto.randomBytes(16);
  const cek = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16));
  const nonce = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12));
  const plaintext = Buffer.concat([payload, Buffer.from([2])]);
  const cipher = crypto.createCipheriv('aes-128-gcm', cek, nonce);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final(), cipher.getAuthTag()]);
  const recordSize = Buffer.alloc(4);
  recordSize.writeUInt32BE(4096, 0);
  return Buffer.concat([salt, recordSize, Buffer.from([serverPublic.length]), serverPublic, ciphertext]);
}

export async function sendWebPush(subscription: Subscription, keys: VapidKeys, payload: string) {
  if (!allowedPushEndpoint(subscription.endpoint)) return { ok: false, status: 400, reason: 'unsupported_endpoint' };
  const body = encryptPayload(Buffer.from(payload, 'utf8'), subscription.p256dh, subscription.auth);
  const token = vapidToken(subscription.endpoint, keys);
  const response = await fetch(subscription.endpoint, {
    method: 'POST',
    headers: {
      Authorization: `vapid t=${token}, k=${keys.publicKey}`,
      TTL: '86400',
      Urgency: 'normal',
      'Content-Type': 'application/octet-stream',
      'Content-Encoding': 'aes128gcm',
    },
    body,
    signal: AbortSignal.timeout(10000),
  });
  return { ok: response.ok, status: response.status, reason: response.ok ? '' : (await response.text().catch(() => '')).slice(0, 300) };
}
