'use strict';

const crypto = require('crypto');
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const base64url = (value) => Buffer.from(value).toString('base64')
  .replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
const jsonBase64url = (value) => base64url(JSON.stringify(value));

const responseJson = (response, status, payload, headers = {}) => {
  response.statusCode = status;
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('Pragma', 'no-cache');
  Object.entries(headers).forEach(([key, value]) => response.setHeader(key, value));
  response.setHeader('Content-Type', 'application/json; charset=utf-8');
  response.end(JSON.stringify(payload));
};

const allowedOrigins = () => {
  const configured = String(process.env.LIVEKIT_ALLOWED_ORIGINS || '')
    .split(',').map((origin) => origin.trim()).filter(Boolean);
  return [...new Set([
    'https://iqzodiac.com',
    'https://www.iqzodiac.com',
    'https://usadzoran.github.io',
    ...configured,
  ])];
};

const applyCors = (request, response) => {
  const origin = String(request.headers.origin || '');
  if (!origin || !allowedOrigins().includes(origin)) return false;
  response.setHeader('Access-Control-Allow-Origin', origin);
  response.setHeader('Vary', 'Origin');
  response.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  response.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  response.setHeader('Access-Control-Max-Age', '600');
  return true;
};

const bearer = (request) => {
  const match = /^Bearer\s+(.+)$/i.exec(String(request.headers.authorization || '').trim());
  return match?.[1] || '';
};

const supabaseRequest = async (path, accessToken, options = {}) => {
  const supabaseUrl = String(process.env.SUPABASE_URL || '').replace(/\/$/, '');
  const supabaseKey = String(process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY || '');
  if (!supabaseUrl || !supabaseKey) throw new Error('supabase_not_configured');
  const response = await fetch(`${supabaseUrl}${path}`, {
    ...options,
    headers: {
      apikey: supabaseKey,
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json',
      ...(options.headers || {}),
    },
  });
  const body = await response.json().catch(() => null);
  return { response, body };
};

const signToken = (user, roomName, canPublish) => {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: 'HS256', typ: 'JWT' };
  const payload = {
    iss: String(process.env.LIVEKIT_API_KEY),
    sub: user.id,
    name: String(user.user_metadata?.display_name || user.user_metadata?.name || 'IQZodiac member').slice(0, 80),
    iat: now,
    nbf: now - 3,
    exp: now + 300,
    video: {
      roomJoin: true,
      room: roomName,
      canPublish: Boolean(canPublish),
      canSubscribe: true,
      canPublishData: false,
    },
  };
  const encoded = `${jsonBase64url(header)}.${jsonBase64url(payload)}`;
  const signature = base64url(crypto.createHmac('sha256', String(process.env.LIVEKIT_API_SECRET)).update(encoded).digest());
  return `${encoded}.${signature}`;
};

const parseBody = (request) => {
  if (request.body && typeof request.body === 'object') return request.body;
  if (typeof request.body === 'string' && request.body.length <= 4096) {
    try { return JSON.parse(request.body); } catch { return null; }
  }
  return null;
};

async function handleAdultLiveToken(request, response) {
  response.setHeader('Cache-Control', 'no-store');
  if (!applyCors(request, response)) {
    responseJson(response, 403, { error: { code: 'origin_not_allowed', message: 'This origin is not allowed.' } });
    return;
  }
  if (request.method === 'OPTIONS') { response.statusCode = 204; response.end(); return; }
  if (request.method !== 'POST') {
    responseJson(response, 405, { error: { code: 'method_not_allowed', message: 'Use POST.' } }, { Allow: 'POST, OPTIONS' });
    return;
  }
  if (!process.env.LIVEKIT_URL || !process.env.LIVEKIT_API_KEY || !process.env.LIVEKIT_API_SECRET) {
    responseJson(response, 503, { error: { code: 'premium_live_unavailable', message: 'Premium Live is not configured.' } });
    return;
  }

  const accessToken = bearer(request);
  if (!accessToken) {
    responseJson(response, 401, { error: { code: 'auth_required', message: 'A Supabase access token is required.' } });
    return;
  }
  const body = parseBody(request);
  const liveSessionId = String(body?.liveSessionId || '');
  if (!UUID_RE.test(liveSessionId)) {
    responseJson(response, 400, { error: { code: 'invalid_live_session', message: 'A valid live session id is required.' } });
    return;
  }

  const userResult = await supabaseRequest('/auth/v1/user', accessToken);
  if (!userResult.response.ok || !userResult.body?.id) {
    responseJson(response, 401, { error: { code: 'invalid_session', message: 'The account session is invalid or expired.' } });
    return;
  }
  const accessResult = await supabaseRequest('/rest/v1/rpc/premium_live_get_token_access', accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_live_id: liveSessionId }),
  });
  if (!accessResult.response.ok) {
    responseJson(response, accessResult.response.status >= 500 ? 503 : 403, {
      error: { code: 'premium_live_access_denied', message: 'Premium Live access is unavailable or not authorized.' },
    });
    return;
  }
  const access = Array.isArray(accessResult.body) ? accessResult.body[0] : accessResult.body;
  const expectedRoom = `iqz-premium-live-${liveSessionId}`;
  if (!access || access.room_name !== expectedRoom || typeof access.can_publish !== 'boolean') {
    responseJson(response, 403, { error: { code: 'premium_live_access_denied', message: 'Premium Live access is not authorized.' } });
    return;
  }

  const token = signToken(userResult.body, expectedRoom, access.can_publish);
  responseJson(response, 200, {
    token,
    url: String(process.env.LIVEKIT_URL),
    roomName: expectedRoom,
    canPublish: access.can_publish,
    expiresInSeconds: 300,
  });
}

module.exports = handleAdultLiveToken;
