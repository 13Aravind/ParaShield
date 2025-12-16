// server/services/payloadBuilder.js
// Build a safe ML payload object from an Express request + user record.
// Exports: async function buildMlPayloadFromReq(req, user, helpers = {})

export async function buildMlPayloadFromReq(req, user = {}, helpers = {}) {
  // helpers: optional functions you passed from controller:
  //  - countLoginEvents(userId) -> number
  //  - countFailedAttempts(userId) -> number
  const {
    countLoginEvents = async () => 0,
    countFailedAttempts = async () => 0
  } = helpers;

  // 1) time features
  const now = new Date();
  // prefer client-specified time_of_day / weekday if present (testing), otherwise use server time
  let hour = typeof req.body?.time_of_day !== 'undefined'
    ? Number(req.body.time_of_day)
    : now.getHours();
  // normalize 0-23
  if (Number.isNaN(hour) || hour < 0 || hour > 23) hour = now.getHours();

  // JS getDay(): 0 (Sun) - 6 (Sat)
  const jsDay = typeof req.body?.weekday !== 'undefined'
    ? Number(req.body.weekday)
    : now.getDay();
  // Your model expects weekday 0..6 with 0 = Monday? (your earlier code used transformation).
  // Here we mimic your controller behaviour: convert JS day to 0=Mon,...6=Sun
  const weekday = (typeof req.body?.weekday !== 'undefined')
    ? Number(req.body.weekday)
    : (jsDay === 0 ? 6 : jsDay - 1);

  // 2) IP address extraction (best-effort)
  const ipHeader = (req.headers && (req.headers['x-forwarded-for'] || req.headers['x-real-ip'])) || null;
  const remote = req.socket?.remoteAddress || null;
  const ipRaw = ipHeader ? String(ipHeader).split(',')[0].trim() : (remote ? String(remote) : '');

  // 3) User-Agent parsing (very small heuristic)
  const ua = (req.headers && req.headers['user-agent']) ? String(req.headers['user-agent']).toLowerCase() : '';
  let device_type = 'unknown';
  if (/mobile|android|iphone|ipad|phone/i.test(ua)) device_type = 'mobile';
  else if (/tablet/i.test(ua)) device_type = 'tablet';
  else if (ua.length > 0) device_type = 'desktop';

  let browser = 'chrome';
  if (ua.includes('firefox')) browser = 'firefox';
  else if (ua.includes('safari') && !ua.includes('chrome')) browser = 'safari';
  else if (ua.includes('edge')) browser = 'edge';
  else if (ua.includes('opera') || ua.includes('opr/')) browser = 'opera';
  else if (ua.includes('chrome')) browser = 'chrome';

  // 4) Numeric + categorical fields: prefer req.body, otherwise reasonable defaults
  const device_trust = Number(req.body?.device_trust ?? 0);   // 0..1 or int
  const ip_risk = Number(req.body?.ip_risk ?? 0.0);         // 0..1 float
  const country_allowance = Number(req.body?.country_allowance ?? 1); // 0/1
  const login_frequency = Number(req.body?.login_frequency ?? (await countLoginEvents(user._id?.toString?.() ?? '') || 0));
  const past_failed_logins = Number(req.body?.past_failed_logins ?? (await countFailedAttempts(user._id?.toString?.() ?? '') || 0));
  const app = String(req.body?.app ?? (req.body?.application ?? 'app1'));
  const special_privilege = Number(req.body?.special_privilege ?? (user?.isAdmin ? 1 : 0) ?? 0);
  const session_duration = Number(req.body?.session_duration ?? 0.0);

  // Ensure sane numeric values
  const safe = (v, fallback = 0) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  };

  const payload = {
    device_trust: safe(device_trust, 0),
    ip_risk: safe(ip_risk, 0.0),
    country_allowance: safe(country_allowance, 1),
    time_of_day: safe(hour, now.getHours()),
    weekday: safe(weekday, 3),
    login_frequency: safe(login_frequency, 0),
    past_failed_logins: safe(past_failed_logins, 0),
    app: app || 'app1',
    special_privilege: safe(special_privilege, 0),
    device_type: req.body?.device_type || device_type || 'desktop',
    browser: req.body?.browser || browser || 'chrome',
    session_duration: safe(session_duration, 0.0),

    // helpful debugging meta (not used by model but useful in logs)
    _meta: {
      ip: ipRaw,
      userAgent: req.headers?.['user-agent'] ?? '',
      userId: user?._id?.toString?.() ?? null
    }
  };

  return payload;
}
