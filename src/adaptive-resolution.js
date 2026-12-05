export function initialPixelRatio(width, height, deviceRatio = 1, profile = { dprCap: 1.5, pixelBudget: 2200000 }) {
  // Bound full-screen buffers, including the separate product canvas.
  return Math.max(.5, Math.min(deviceRatio, profile.dprCap, Math.sqrt(profile.pixelBudget / Math.max(1, width * height))));
}

// Hysteresis prevents resolution oscillation; no GPU readback or canvas resize.
export function createAdaptiveResolution(initial = 1) {
  let scale = initial, average = 16.67, seconds = 0, slow = 0, fast = 0, cooldown = 4;
  return {
    sample(ms, { busy = false, targetMs = 1000 / 60 } = {}) {
      // Ignore tab resume, loading stalls and debugging pauses.
      if (!Number.isFinite(ms) || ms <= 0 || ms > 250) return null;
      const dt = ms / 1000;
      average += (ms - average) * (1 - Math.exp(-dt / .65));
      seconds += dt; cooldown = Math.max(0, cooldown - dt);
      slow = average > Math.max(22, targetMs * 1.25) ? slow + dt : 0;
      fast = average < targetMs * 1.08 ? fast + dt : 0;
      if (seconds < 4 || cooldown > 0 || busy) return null;
      let next = scale;
      if (slow > 1.8) next = Math.max(.45, scale - .1);
      else if (fast > 18) next = Math.min(1, scale + .05);
      if (Math.abs(next - scale) < .001) return null;
      scale = Number(next.toFixed(2)); slow = fast = 0; cooldown = 6;
      return scale;
    }
  };
}
