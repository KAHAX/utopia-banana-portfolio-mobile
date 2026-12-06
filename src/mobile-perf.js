// Mobile 2-mode performance controller: FAST (direct-to-screen crisp) and HD (bloom + reflections).
// Keeps lighting and shadows consistent across both modes with zero sudden pipeline pops.

const LEVELS = [
  { id: 0, label: 'FAST', cn: '流畅', scale: 0.85, bloom: false, godRays: false, shadows: true, reflections: false },
  { id: 1, label: 'HD',   cn: '高清', scale: 0.92, bloom: true,  godRays: true,  shadows: true, reflections: true  },
];

const MODES = [
  { key: 'fast', badge: 'FAST', title: '流畅模式', level: 0 },
  { key: 'hd',   badge: 'HD',   title: '高清模式', level: 1 },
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
  // Default to FAST (direct-to-screen crisp rendering); ?perf=hd starts in HD.
  let modeIndex = urlMode === 'hd' ? 1 : 0;
  let activeLevel = MODES[modeIndex].level;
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
    button.textContent = mode.badge;
    button.title = `${mode.title}（点击切换）`;
    button.setAttribute('aria-label', button.title);
    button.classList.toggle('is-pixel', activeLevel === 0);
  }

  button.onclick = () => {
    onActivity();
    modeIndex = (modeIndex + 1) % MODES.length;
    const mode = MODES[modeIndex];
    activeLevel = mode.level;
    renderButton();
    onChange(LEVELS[activeLevel]);
    showNote(`已切换 · ${mode.title}`);
  };

  renderButton();
  onChange(LEVELS[activeLevel]);

  return {
    hw,
    get level() { return LEVELS[activeLevel]; },
    sample() {},
  };
}
