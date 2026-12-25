import { env, pipeline, RawImage } from "https://cdn.jsdelivr.net/npm/@xenova/transformers@2.17.2/dist/transformers.min.js";

env.allowLocalModels = false;
env.backends.onnx.wasm.numThreads = 1;

// Only model files are downloaded. The ticket pixels stay in this worker.
const reader = pipeline("image-to-text", "Xenova/trocr-small-handwritten", {
  quantized: true,
  revision: "02bea33ca09a70e2e2d91140a7e6e1a729606a5b",
});

self.onmessage = async ({ data: lines }) => {
  try {
    const read = await reader;
    for (const [index, line] of lines.entries()) {
      const input = new RawImage(line.data, line.width, line.height, 4);
      const [result] = await read(input, { max_new_tokens: 28 });
      const width = Math.round(line.width * .18);
      const column = new Uint8ClampedArray(width * line.height * 4);
      for (let y = 0; y < line.height; y++) {
        const start = y * line.width * 4;
        column.set(line.data.subarray(start, start + width * 4), y * width * 4);
      }
      const [count] = await read(new RawImage(column, width, line.height, 4), { max_new_tokens: 6 });
      self.postMessage({ index, text: result.generated_text, count: count.generated_text });
    }
  } catch {
    self.postMessage({ error: true });
  }
};
