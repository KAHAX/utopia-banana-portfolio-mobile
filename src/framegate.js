/** Optional diagnostic frame cap. Never changes the default rendering path. */
export function createFrameGate(fps = 0) {
  const interval = fps > 0 ? 1000 / fps : 0;
  let next = null;
  return now => {
    if (!interval) return true;
    if (next === null || now - next > 1000) {
      next = now + interval;
      return true;
    }
    if (now + 0.01 < next) return false;
    // Keep cadence across 144/60 Hz ratios; don't accumulate timer drift or
    // try to render a burst of missed frames after a stalled callback.
    next += (Math.floor(Math.max(0, now - next) / interval) + 1) * interval;
    return true;
  };
}
