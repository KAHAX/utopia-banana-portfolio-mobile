// Mobile hardware profiler + real-time crisp HD LOD controller (no blurry pixelation!).
// Adjusts render resolution, bloom, god-rays, and shadows cleanly while keeping every frame sharp.

const LEVELS = [
  { id: 0, label: 'HD',   cn: '高清', scale: 0.85, bloom: true,  godRays: true,  shadows: true,  reflections: true },
  { id: 1, label: 'FAST', cn: '流畅', scale: 0.72, bloom: false, godRays: true,  shadows: true,  reflections: false },
  { id: 2, label: 'LITE', cn: '极速', scale: 0.62, bloom: false, godRays: false, shadows: false, reflections: false },
];

const MODES = [
  { key: 'auto', badge: 'AUTO', title: '智能流畅（自动降载保清晰）' },
  { key: 'hd',   badge: 'HD',   title: '高清模式', level: 0 },
  { key: 'fast', badge: 'FAST', title: '流畅模式', level: 1 },
  { key: 'lite', badge: 'LITE', title: '极速模式', level: 2 },
];

export function detectMobileTier(gl) {
  let gpu = '';
  try {
    const ext = gl?.getExtension?.('WEBGL_debug_renderer_info');
    if (ext) gpu = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
  } catch {}
  const mem = Number(globalThis.navigator?.deviceMemory || 0);
  const cores = Number(globalThis.navigator?.hardwareConcurrency || 0);
  const lowGpu = /Mali-G5|Mali-T|Adreno \(TM\) [345]|Adreno \(TM\) 61[0-9]|PowerVR|SwiftShader|Apple A1[01]/i.test(gpu);
  const highGpu = /Apple GPU|Apple A1[5-9]|Adreno \(TM\) [78]|Mali-G7[1289]|Immortalis|RTX|GTX|RX /i.test(gpu);

  let tier = 1;
  if (lowGpu || (mem > 0 && mem <= 3) || (cores > 0 && cores <= 4)) tier = 0;
  else if (highGpu && (mem === 0 || mem >= 6)) tier = 2;
  return { tier, gpu, mem, cores };
}

export function createMobilePerf({ gl, onChange, onActivity = () => {} }) {
  const hw = detectMobileTier(gl);
  const params = new URLSearchParams(location.search);
  const urlMode = params.get('perf');
  let modeIndex = urlMode === 'fast' ? 2 : urlMode === 'lite' ? 3 : urlMode === 'hd' ? 1 : 0;
  // Mid/low phones start directly in FAST (crisp HD without 11-pass bloom) for instant smooth feel.
  let autoLevel = hw.tier === 2 ? 0 : 1;
  let activeLevel = MODES[modeIndex].level ?? autoLevel;

  let avgMs = 24;
  let elapsed = 0;
  let slowSec = 0;
  let fastSec = 0;
  let spikes = 0;
  let spikeWindow = 0;
  let cooldown = 3.0;
  let noteTimer = 0;

  const button = document.createElement('button');
  button.id = 'mobile-perf-btn';
  button.type = 'button';
  button.setAttribute('translate', 'no');
  const note = document.createElement('span');
  note.id = 'mobile-perf-note';
  note.setAttribute('role', 'status');
  note.setAttribute('translate', 'no');
  document.body.append(button, note);

  const header = document.getElementById('topbar');
  const align = () => {
    const top = `${(header?.getBoundingClientRect().bottom ?? 72) + 12}px`;
    button.style.top = top;
    note.style.top = top;
  };
  if (header) new ResizeObserver(align).observe(header);
  align();

  function showNote(text) {
    clearTimeout(noteTimer);
    note.textContent = text;
    note.classList.add('is-visible');
    noteTimer = setTimeout(() => note.classList.remove('is-visible'), 2000);
  }

  function renderButton() {
    const mode = MODES[modeIndex];
    const lvl = LEVELS[activeLevel];
    button.textContent = mode.key === 'auto' ? (activeLevel > 0 ? lvl.label : 'AUTO') : mode.badge;
    button.title = `${mode.title} · 当前：${lvl.cn}`;
    button.setAttribute('aria-label', button.title);
    button.classList.toggle('is-pixel', activeLevel > 0);
  }

  function applyLevel(nextLevel, announce = false) {
    const clamped = Math.max(0, Math.min(LEVELS.length - 1, nextLevel));
    const changed = clamped !== activeLevel;
    activeLevel = clamped;
    renderButton();
    if (changed) {
      const cfg = LEVELS[activeLevel];
      onChange(cfg);
      if (announce) showNote(`自动优化 · ${cfg.cn}模式`);
    }
  }

  button.onclick = () => {
    onActivity();
    modeIndex = (modeIndex + 1) % MODES.length;
    const mode = MODES[modeIndex];
    const target = mode.level ?? autoLevel;
    const prev = activeLevel;
    activeLevel = target;
    renderButton();
    if (activeLevel !== prev) onChange(LEVELS[activeLevel]);
    showNote(`${mode.title}（${LEVELS[activeLevel].cn}）`);
  };

  renderButton();
  onChange(LEVELS[activeLevel]);

  return {
    hw,
    get level() { return LEVELS[activeLevel]; },
    sample(ms, { busy = false } = {}) {
      if (MODES[modeIndex].key !== 'auto') return;
      if (!Number.isFinite(ms) || ms <= 0 || ms > 300) return;
      const dt = ms / 1000;
      avgMs += (ms - avgMs) * (1 - Math.exp(-dt / 0.55));
      elapsed += dt;
      cooldown = Math.max(0, cooldown - dt);
      spikeWindow += dt;
      if (ms > 55) spikes++;
      if (spikeWindow > 2.2) { spikeWindow = 0; spikes = 0; }

      slowSec = avgMs > 36 ? slowSec + dt : Math.max(0, slowSec - dt * 0.5);
      fastSec = avgMs < 22 ? fastSec + dt : 0;

      if (elapsed < 2.0 || cooldown > 0 || busy) return;

      if ((slowSec > 1.2 || spikes >= 3) && autoLevel < LEVELS.length - 1) {
        autoLevel++;
        slowSec = 0; fastSec = 0; spikes = 0; cooldown = 4.0;
        applyLevel(autoLevel, true);
      } else if (fastSec > 10 && autoLevel > (hw.tier === 0 ? 1 : 0)) {
        autoLevel--;
        slowSec = 0; fastSec = 0; cooldown = 8;
        applyLevel(autoLevel, true);
      }
    },
  };
}
