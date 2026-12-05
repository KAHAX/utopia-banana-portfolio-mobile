// Mobile hardware profiler + real-time lag detector with stylized pixelation fallback.
// Keeps phones silky smooth while preserving atmosphere, lighting, and interactions.

const LEVELS = [
  { id: 0, label: 'HD',  cn: '高清',     scale: 0.78, pixelSize: 0,   bloom: true,  godRays: true,  reflections: true },
  { id: 1, label: 'PX',  cn: '微像素',   scale: 0.52, pixelSize: 3.0, bloom: false, godRays: true,  reflections: false },
  { id: 2, label: 'PX+', cn: '复古像素', scale: 0.36, pixelSize: 5.0, bloom: false, godRays: false, reflections: false },
];

const MODES = [
  { key: 'auto',  badge: 'AUTO', title: '智能性能（卡顿自动像素化）' },
  { key: 'hd',    badge: 'HD',   title: '高清模式',   level: 0 },
  { key: 'px',    badge: 'PX',   title: '微像素流畅模式', level: 1 },
  { key: 'retro', badge: 'PX+',  title: '复古像素极速模式', level: 2 },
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

  let tier = 1; // mid default
  if (lowGpu || (mem > 0 && mem <= 3) || (cores > 0 && cores <= 4)) tier = 0;
  else if (highGpu && (mem === 0 || mem >= 6)) tier = 2;
  return { tier, gpu, mem, cores };
}

export function createMobilePerf({ gl, onChange, onActivity = () => {} }) {
  const hw = detectMobileTier(gl);
  const params = new URLSearchParams(location.search);
  const urlMode = params.get('pixel');
  let modeIndex = urlMode === '1' ? 2 : urlMode === '2' ? 3 : urlMode === '0' ? 1 : 0;
  // Budget phones start directly in Soft Pixel so even the intro runs smoothly.
  let autoLevel = hw.tier === 0 ? 1 : 0;
  let activeLevel = MODES[modeIndex].level ?? autoLevel;

  let avgMs = 24;
  let elapsed = 0;
  let slowSec = 0;
  let fastSec = 0;
  let spikes = 0;
  let spikeWindow = 0;
  let cooldown = 3.5;
  let noteTimer = 0;

  // Discreet top-left toggle matching #day-night & #weather-toggle.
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
    noteTimer = setTimeout(() => note.classList.remove('is-visible'), 2200);
  }

  function renderButton() {
    const mode = MODES[modeIndex];
    const lvl = LEVELS[activeLevel];
    const isPixel = lvl.pixelSize > 0.5;
    button.textContent = mode.key === 'auto' ? (isPixel ? lvl.label : 'AUTO') : mode.badge;
    button.title = `${mode.title} · 当前：${lvl.cn}`;
    button.setAttribute('aria-label', button.title);
    button.classList.toggle('is-pixel', isPixel);
  }

  function applyLevel(nextLevel, announce = false) {
    const clamped = Math.max(0, Math.min(LEVELS.length - 1, nextLevel));
    const changed = clamped !== activeLevel;
    activeLevel = clamped;
    renderButton();
    if (changed) {
      const cfg = LEVELS[activeLevel];
      onChange(cfg);
      if (announce) {
        showNote(cfg.pixelSize > 0.5 ? `流畅保护 · ${cfg.cn}` : '性能恢复 · 高清');
      }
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
      fastSec = avgMs < 23 ? fastSec + dt : 0;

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
