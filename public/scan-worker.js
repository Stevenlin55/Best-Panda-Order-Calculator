import { env, pipeline, RawImage } from "https://cdn.jsdelivr.net/npm/@xenova/transformers@2.17.2/dist/transformers.min.js";

env.allowLocalModels = false;
env.backends.onnx.wasm.numThreads = 1;

// Only model files are downloaded. The ticket pixels stay in this worker.
const reader = pipeline("image-to-text", "Xenova/trocr-small-handwritten", {
  quantized: true,
  revision: "02bea33ca09a70e2e2d91140a7e6e1a729606a5b",
});

function crop(line, left, right, padding = 0) {
  const width = right - left + padding * 2;
  const pixels = new Uint8ClampedArray(width * line.height * 4).fill(255);
  for (let y = padding; y < line.height - padding; y++) {
    const start = (y * line.width + left) * 4;
    pixels.set(line.data.subarray(start, start + (right - left) * 4), (y * width + padding) * 4);
  }
  return new RawImage(pixels, width, line.height, 4);
}

self.onmessage = async ({ data: lines }) => {
  try {
    const read = await reader;
    for (const [index, line] of lines.entries()) {
      const column = Math.round(line.width * .18);
      const [count] = await read(crop(line, 0, column), { max_new_tokens: 6 });
      const [dish] = await read(crop(line, column, Math.round(line.width * .89), 8), { max_new_tokens: 28 });
      const [full] = await read(new RawImage(line.data, line.width, line.height, 4), { max_new_tokens: 28 });
      self.postMessage({ index, text: full.generated_text, dish: dish.generated_text, count: count.generated_text });
    }
  } catch {
    self.postMessage({ error: true });
  }
};
