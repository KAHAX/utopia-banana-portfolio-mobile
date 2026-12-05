# 乌托邦的香蕉 · Utopia Banana（手机适配版）

一个可以探索的 Three.js 3D 浮岛作品集，包含自动贩卖机、邮箱、收音机、实时音频可视化、昼夜与雨雪切换、17 项交互成就以及自主巡航的小机器人「轨轨」。

本仓库为 **手机端专属适配版（v166-mobile）**，保留原版完整视觉氛围与交互体验的同时，内置：
- 轻量移动端地形与草丛模型（`survey-island-mobile-v166.glb`、`roadside-grass-mobile-v151.glb`）
- 移动端硬件性能分级与实时帧耗时监测（`src/mobile-perf.js`）
- 卡顿自动平滑切换为风格化像素渲染（微像素 `PX` / 复古像素 `PX+`），支持左上角按钮随时切换 `AUTO / HD / PX / PX+`
- 竖屏触控防误滑与安全区 HUD 布局

> 电脑端默认版：https://utopia-banana-portfolio.pages.dev/（源码：https://github.com/KAHAX/utopia-banana-portfolio）

## 本地启动

安装 Node.js 22+，在仓库根目录运行：

```sh
npm ci
npm run dev
```

打开终端中显示的本地地址即可预览。

## 生产构建和预览

```sh
npm run build
npm run preview
```

静态构建产物输出到 `dist/`。

## Cloudflare Pages 部署设置

- 生产分支：`main`
- 根目录：`/`
- 构建命令：`npm run build`
- 输出目录：`dist`

页面入口为 `index.html`，交互源码位于 `src/`，模型、音频、字体和作品图片位于 `public/`。主场景与备用场景已拆分为 glTF 与相邻二进制分块（每块 ≤ 16 MiB），部署时请一并保留。
