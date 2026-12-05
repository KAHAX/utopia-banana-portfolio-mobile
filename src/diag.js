/**
 * diag.js — 诊断用的探针，只在 `?diag=` 时才开。
 *
 * 这里要先说清楚一件事，否则后面所有的结论都会站不住：
 *
 *   **页面里的 JavaScript 只看得见「WebGL 自己输出到画布上的那张图」，
 *   看不见浏览器最后合成出来的那一层。**
 *
 * 所以有两种「黑」，必须分开：
 *
 *   A. WebGL 输出的黑：画布上真的有一块是黑的。这是 GPU、后处理链、或者
 *      画布被重新分配造成的。页面里能看见，本模块能测。
 *   B. 合成的黑：WebGL 输出得好好的，浏览器把它摆到屏幕上的时候中间出了
 *      问题（画布后备存储被换掉、合成器的一块瓦片没传上去）。页面里看不见，
 *      本模块测不到——只能靠录屏或者屏幕录像。
 *
 * 这个模块做两件事：
 *
 *   1. **把画布的每一次重分配记下来。** 画布的 width/height 一变，后备存储
 *      就重新分配、画布被清空。如果黑块和这些时间点对得上，方向就清楚了。
 *   2. **每一帧渲染之后做一次帧间差分。** 把整块画布缩成 48×27，和上一帧
 *      比：哪里「本来是有东西的，这一下暗到四分之一以下」，哪里就是黑块，
 *      连它变成什么颜色也一起报出来。
 *
 * 采样必须便宜：一次缩放 + 一次 5KB 的读回，每帧都做也就零点几毫秒。
 */

const GW = 48;   /* 缩略图宽 */
const GH = 27;   /* 缩略图高 */

const lum = (d, p) => (d[p] * 0.3 + d[p + 1] * 0.59 + d[p + 2] * 0.11) / 255;

export function createDiag({ canvas, enabled = false, every = 1, describe = null, inspectBuffers = null } = {}) {
  const state = {
    enabled,
    every: Math.max(1, every),
    frames: 0,
    allocs: [],      /* 每一次画布重分配 */
    blackEvents: [], /* 每一次「突然变黑」 */
    log: [],         /* 所有发生过的事，按时间顺序 */
    probeMs: 0,
    maxProbeMs: 0,
  };

  /* 缩略图与上一帧 */
  let probe = null, pctx = null, prev = null;
  function ensureProbe() {
    if (pctx) return;
    probe = document.createElement('canvas');
    probe.width = GW; probe.height = GH;
    pctx = probe.getContext('2d', { willReadFrequently: true });
  }

  function log(line) {
    if (!state.enabled) return;
    console.log('[diag]', line);
  }

  /**
   * 记一件事：重分配、分辨率变化、上下文丢失……
   * 每一条都带时间戳，这样能和「黑块出现在哪一刻」对上。
   */
  function note(msg) {
    if (!state.enabled) return;
    const t = performance.now();
    /* 墙钟也要记：屏幕录像是按真实时间录的，两边的时间戳必须能对上 */
    const line = `t=${t.toFixed(1)} w=${Date.now()} ${msg}`;
    state.allocs.push(line);
    if (state.allocs.length > 400) state.allocs.shift();
    state.log.push(line);
    if (state.log.length > 400) state.log.shift();
    log(line);
  }

  /**
   * 把一张画布的尺寸变化都记下来。
   *
   * three 的 renderer.setSize() 做的是 canvas.width = …；那一下会重新分配
   * 后备存储，WebGL 规范说这时画布被清空。浏览器的合成器如果正好在清空
   * 和重画之间取了一帧，用户看到的就是一块黑。
   */
  function watchCanvas(target, label) {
    if (!target || !state.enabled) return;
    for (const prop of ['width', 'height']) {
      const desc = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, prop);
      if (!desc || !desc.get) continue;
      Object.defineProperty(target, prop, {
        configurable: true,
        enumerable: true,
        get() { return desc.get.call(this); },
        set(v) {
          const old = desc.get.call(this);
          note(`ALLOC ${label}.${prop} ${old}→${v}${old === v ? " (same-size write)" : ""}`);
          desc.set.call(this, v);
        },
      });
    }
  }

  /**
   * 每一帧渲染之后调一次。
   *
   * 找的是「本来亮着、这突然暗下去」的地方，而不是「黑的地方」——夜里本来
   * 就有大片很暗的背景，按「黑」来找会天天误报。差分才不会。
   */
  function frame() {
    if (!state.enabled) return;
    state.frames++;
    if (state.frames % state.every !== 0) return;
    if (document.hidden) return;
    ensureProbe();
    const t0 = performance.now();
    let d;
    try {
      pctx.drawImage(canvas, 0, 0, GW, GH);
      d = pctx.getImageData(0, 0, GW, GH).data;
    } catch (err) {
      log('probe failed: ' + err.message);
      state.enabled = false;
      return;
    }
    const ms = performance.now() - t0;
    state.probeMs = state.probeMs * 0.9 + ms * 0.1;
    if (ms > state.maxProbeMs) state.maxProbeMs = ms;

    let turned = 0, minX = GW, maxX = -1, minY = GH, maxY = -1;
    let r = 0, g = 0, b = 0;
    if (prev) {
      for (let p = 0; p < d.length; p += 4) {
        const pl = lum(prev, p);
        const l = lum(d, p);
        /* 「本来亮着、这一下暗到四分之一以下」is not enough: at night the
           camera can legitimately swing into a dark corner of the street, and
           that is not a black frame.  A black frame is a place where **nothing
           was drawn**: the picture there is the colour the renderer clears to
           (0x120d22) or the black the browser puts in an emptied buffer.  So
           the new colour has to be one of those two, not merely dark. */
        const empty = (d[p] + d[p + 1] + d[p + 2]) < 40;
        if (pl > 0.25 && l < pl * 0.25 && empty) {
          turned++;
          r += d[p]; g += d[p + 1]; b += d[p + 2];
          const x = (p / 4) % GW, y = Math.floor((p / 4) / GW);
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    prev = d.slice();

    /* 一格是整块画布的 1/(48*27)；超过 20 格就是「一大块」，不是一颗灯泡
       从画面里走过去 */
    if (turned > 20) {
      const line = `BLACK t=${performance.now().toFixed(1)} w=${Date.now()} cells=${turned} ` +
        `x=${minX}..${maxX} y=${minY}..${maxY} ` +
        `rgb(${Math.round(r / turned)},${Math.round(g / turned)},${Math.round(b / turned)})`;
      // Compare direct WebGL readback with the browser's canvas-copy path.
      const gl = canvas.getContext('webgl2');
      if (gl) {
        const sample = new Uint8Array(4);
        const px = Math.min(canvas.width - 1, Math.floor((minX + maxX + 1) / (2 * GW) * canvas.width));
        const py = Math.min(canvas.height - 1, Math.floor((1 - (minY + maxY + 1) / (2 * GH)) * canvas.height));
        gl.readPixels(px, py, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
        log(`DIRECT_GL x=${px} y=${py} rgba=${sample.join(',')} error=${gl.getError()}`);
      }
      inspectBuffers?.();
      state.blackEvents.push(line);
      if (state.blackEvents.length > 60) state.blackEvents.shift();
      state.log.push(line);
      if (state.log.length > 400) state.log.shift();
      log(line);
      /* Hand this exact frame to the machine, before the next one replaces it.
         A black frame that nobody can look at is a black frame nobody can
         argue about. */
      saveFrame(line);
      /* …and the state of every size that was in play at that moment. */
      if (describe) {
        try {
          const d = describe();
          state.log.push('  STATE ' + d);
          log('STATE ' + d);
        } catch (e) { /* a state that cannot be read is still a state */ }
      }
    }
  }

  /**
   * Put the frame that just went black on disk.
   *
   * The probe runs inside the frame, right after the picture was drawn, so the
   * canvas still holds that frame when toBlob() is called.  The file goes to
   * the little video tool that is running on this machine; if it is not there
   * the post fails and nothing else happens.
   */
  function saveFrame(line) {
    if (!state.enabled) return;
    const stamp = line.match(/t=([\d.]+)/)?.[1] || String(Date.now());
    try {
      canvas.toBlob(async (blob) => {
        if (!blob) return;
        try {
          await fetch('http://127.0.0.1:5190/__savebin?name=black_' + stamp + '.png', {
            method: 'POST',
            body: await blob.arrayBuffer(),
          });
        } catch { /* the tool is not running — that is fine */ }
      }, 'image/png');
    } catch { /* a canvas that cannot be read is a canvas that cannot be saved */ }
  }

  /**
   * 上下文丢失。
   *
   * WebGL 上下文一丢，浏览器的合成器会把那块画布画成黑色——这正好是用户看到的
   * 「大块黑矩形」。事件本身不冒泡，所以要在 canvas 上直接听。
   */
  function watchContext(target, label) {
    if (!target || !state.enabled) return;
    target.addEventListener('webglcontextlost', (e) => {
      note(`CONTEXT-LOST ${label}`);
      state.contextLost = (state.contextLost || 0) + 1;
    });
    target.addEventListener('webglcontextrestored', () => {
      note(`CONTEXT-RESTORED ${label}`);
    });
  }

  /** 探针自己花掉多少时间——诊断不能把被诊断的东西拖垮 */
  function cost() {
    return `probe ${state.probeMs.toFixed(2)}ms (峰值 ${state.maxProbeMs.toFixed(1)}ms) · 黑块 ${state.blackEvents.length} 次 · 重分配 ${state.allocs.length} 次`;
  }

  /** 最近发生的几件事——铺在 stats 浮层上，读日志不用开控制台 */
  function recent(n = 4) {
    return state.log.slice(-n);
  }

  return { state, note, watchCanvas, watchContext, frame, cost, recent, log };
}
