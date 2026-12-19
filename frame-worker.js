// Encodes film frames to JPEG off the main thread, so caching the video never blocks scrolling.
// In:  { i, bmp: ImageBitmap (transferred), w, h }
// Out: { i, blob }
let canvas = null, ctx = null;

self.onmessage = async (e) => {
  const { i, bmp, w, h } = e.data;
  try {
    if (!canvas || canvas.width !== w || canvas.height !== h) {
      canvas = new OffscreenCanvas(w, h);
      ctx = canvas.getContext("2d", { alpha: false });
    }
    ctx.drawImage(bmp, 0, 0, w, h);
    bmp.close();
    const blob = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.85 });
    self.postMessage({ i, blob });
  } catch {
    self.postMessage({ i, blob: null });
  }
};
