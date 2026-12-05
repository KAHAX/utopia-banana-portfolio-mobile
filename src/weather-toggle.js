// Rain/snow manual toggle matching #day-night's thin-line warm-white aesthetic.
export function createWeatherToggle({ weatherScore, onActivity = () => {}, onToggle = () => {} }) {
  const button = document.createElement('button');
  button.id = 'weather-toggle';
  button.type = 'button';
  button.setAttribute('translate', 'no');
  // Matched optical bounding box (x: 1..35, y: 2..29) and stroke weight to #day-night's spiral sun/moon.
  button.innerHTML = `<svg viewBox="0 0 36 32" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round">
    <g class="wx-rain">
      <path d="M10 3C10 3 4.2 10.2 4.2 14.4a5.8 5.8 0 0 0 11.6 0C15.8 10.2 10 3 10 3Z"/>
      <path d="M4.2 22.8 1.8 28.6M10 23.6 7.6 29.4M15.8 22.4 13.6 27.8"/>
    </g>
    <g class="wx-snow">
      <path d="M25.5 4.2v23.6M15.3 10.1l20.4 11.8M35.7 10.1 15.3 21.9"/>
      <path d="M23.1 7l2.4 2.2L27.9 7M23.1 25l2.4-2.2 2.4 2.2M17.5 13.5l2.3-1.2.5-2.7M33.5 18.5l-2.3 1.2-.5 2.7M33.5 13.5l-2.3-1.2-.5-2.7M17.5 18.5l2.3 1.2.5 2.7"/>
    </g>
  </svg>`;
  document.body.append(button);

  const header = document.getElementById('topbar');
  const align = () => {
    button.style.top = `${(header?.getBoundingClientRect().bottom ?? 72) + 12}px`;
  };
  if (header) new ResizeObserver(align).observe(header);
  align();

  let lastSnow = null;
  function describe(snow) {
    const isSnow = !!snow;
    if (lastSnow === isSnow) return;
    lastSnow = isSnow;
    button.setAttribute('aria-label', isSnow ? '切换雨天 / Switch to rain' : '切换雪天 / Switch to snow');
    button.setAttribute('aria-pressed', String(isSnow));
    button.title = isSnow ? '切换雨天 · Rain' : '切换雪天 · Snow';
    button.classList.toggle('is-snow', isSnow);
  }

  button.onclick = () => {
    onActivity();
    const target = weatherScore.toggle();
    onToggle(target >= 0.5);
    describe(target >= 0.5);
  };

  describe(weatherScore.state.snow >= 0.5);

  return {
    sync(snow) {
      describe(snow >= 0.5);
    },
  };
}
