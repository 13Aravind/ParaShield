// client/src/utils/collectClientSignals.js
// Simple helper to collect client-side signals to send to the ML model.

export function getDeviceTypeFromUA(ua = navigator.userAgent || '') {
  ua = ua.toLowerCase();
  if (/mobile|android|iphone|ipod/i.test(ua)) return 'mobile';
  if (/ipad|tablet/i.test(ua)) return 'tablet';
  if (/windows|macintosh|linux/i.test(ua)) return 'desktop';
  return 'unknown';
}

export function getBrowserFromUA(ua = navigator.userAgent || '') {
  const m = ua.match(/(OPR|Opera|Edg|Edge|Chrome|CriOS|Firefox|Safari)/i);
  if (!m) return 'unknown';
  const b = m[0].toLowerCase();
  if (b === 'opr') return 'opera';
  if (b === 'crios') return 'chrome';
  if (b === 'edg') return 'edge';
  return b;
}

/**
 * collectClientSignals(options)
 * options:
 *   appName - string (default 'app1')
 *   specialPrivilege - 0/1 (default 0)
 *   deviceTrust - numeric level (default 0)
 *
 * Returns object ready to send to backend login API.
 */
export function collectClientSignals({ appName = 'app1', specialPrivilege = 0, deviceTrust = 0 } = {}) {
  // ensure a page-load timestamp exists so we can compute session duration
  if (!window.__parashield_login_start_ts) window.__parashield_login_start_ts = performance.now();

  const ua = navigator.userAgent || '';
  const session_duration = ((performance.now() - window.__parashield_login_start_ts) / 1000); // seconds

  return {
    app: appName,
    device_type: getDeviceTypeFromUA(ua),
    browser: getBrowserFromUA(ua),
    session_duration: Number(session_duration.toFixed(2)),
    device_trust: Number(deviceTrust),
    special_privilege: Number(specialPrivilege)
  };
}
