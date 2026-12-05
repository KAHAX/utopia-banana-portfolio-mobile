// Device classification is independent of viewport size: resizing desktop keeps desktop quality,
// unless running the dedicated mobile build (__MOBILE_EDITION__) or ?quality=mobile.
export function qualityProfile(nav = {}, search = '', forcedEdition = false) {
  const override = new URLSearchParams(search).get('quality');
  const mobile = override === 'mobile' || (override !== 'desktop' && (forcedEdition ||
    nav.userAgentData?.mobile === true || /Android|iPhone|iPad|iPod/i.test(nav.userAgent || '') ||
    (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1)));
  return Object.freeze({ mobile, dprCap: mobile ? 1 : 1.5, pixelBudget: mobile ? 700000 : 2200000,
    initialScale: mobile ? .85 : 1, fps: mobile ? 30 : 60,
    shadowSize: mobile ? 512 : 1024, shadowInterval: mobile ? .16 : .08,
    reflectionSize: mobile ? 256 : 512, reflectionInterval: mobile ? 200 : 100 });
}
export const QUALITY = qualityProfile(
  globalThis.navigator,
  globalThis.location?.search,
  Boolean(globalThis.__MOBILE_EDITION__) || /\/v\d+-mobile\b/i.test(globalThis.location?.pathname || '')
);
