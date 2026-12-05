// Start independent downloads together; font failure must not prevent the scene loading.
export function beginStartup(loaders, fonts) {
  const assets = Promise.all(loaders.map(load => load()));
  // Attach an error handler immediately, even while renderer setup is synchronous.
  const result = assets.then(value => ({value}), error => ({error}));
  const fontReady = fonts().catch(() => {});
  return async () => {
    const [loaded] = await Promise.all([result, fontReady]);
    if (loaded.error) throw loaded.error;
    return loaded.value;
  };
}
export async function runBatches(items, task, yieldFrame, batchSize = 3) {
  for (let i = 0; i < items.length; i++) {
    await task(items[i], i);
    if ((i + 1) % batchSize === 0 && i + 1 < items.length) await yieldFrame();
  }
}
