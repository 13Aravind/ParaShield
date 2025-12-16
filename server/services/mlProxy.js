// server/services/mlProxy.js
// Safe proxy shim: lazy-imports real ML service and blockchain logger if present.
// If real files are missing/corrupted, this shim returns safe fallback values and never throws on import.

const ML_ENABLED = (process.env.ML_ENABLED ?? 'true').toLowerCase() !== 'false';

/**
 * Try to call the real mlService.scoreLogin if available.
 * Otherwise return { ok: false, error: 'ml_unavailable' } quickly.
 */
export async function scoreLogin(payload, opts = {}) {
  if (!ML_ENABLED) {
    return { ok: false, error: 'ml_disabled_via_env' };
  }

  try {
    // lazy import to avoid startup-time import errors
    const mod = await import('./mlService.js');
    if (mod && typeof mod.scoreLogin === 'function') {
      return await mod.scoreLogin(payload, opts);
    } else {
      return { ok: false, error: 'ml_service_missing_function' };
    }
  } catch (err) {
    // swallow import/require errors and return safe fallback
    console.warn('mlProxy: ML service not available:', err.message?.slice?.(0,200) ?? err);
    return { ok: false, error: 'ml_unavailable' };
  }
}

/**
 * Fire-and-forget blockchain logger. If blockchainLogger is available call it,
 * otherwise just log locally and return a mock result.
 */
export function logAccessAsync(payload) {
  (async () => {
    try {
      const mod = await import('./blockchainLogger.js');
      if (mod && typeof mod.logAccessAsync === 'function') {
        // use their async logger (non-blocking)
        return mod.logAccessAsync(payload);
      } else if (mod && typeof mod.sendToChain === 'function') {
        // fallback: call sendToChain but don't await
        mod.sendToChain(payload).then(r => console.info('mlProxy: onchain result', r)).catch(e => console.warn('mlProxy: onchain error', e));
      } else {
        // no real logger present
        console.info('mlProxy: blockchainLogger not available, skipping on-chain log.');
      }
    } catch (err) {
      // Import failed — safely ignore
      console.info('mlProxy: blockchainLogger not available (import failed).');
    }
  })();
}
