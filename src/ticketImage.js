export async function loadTicket(file) {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, 2000 / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
    const context = canvas.getContext("2d");
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return { preview: canvas.toDataURL("image/jpeg"), pixels: context.getImageData(0, 0, canvas.width, canvas.height) };
  } finally {
    URL.revokeObjectURL(url);
  }
}

// The name is above the left side of the dish list on the restaurant's order pad.
export function nameBounds(pixels, corners) {
  const [left, right] = corners;
  const width = (right.x - left.x) * pixels.width;
  const x = Math.max(0, Math.round(left.x * pixels.width - width * .05));
  const bottom = Math.round(left.y * pixels.height);
  const top = Math.max(0, Math.round(bottom - width * .64));
  if (bottom - top < 32 || width < 64) return null;
  return { x, y: top, width: Math.round(width * .47), height: bottom - top };
}

export function cropName(pixels, bounds) {
  if (!bounds) return null;
  const canvas = document.createElement("canvas");
  canvas.width = bounds.width;
  canvas.height = bounds.height;
  canvas.getContext("2d").putImageData(pixels, -bounds.x, -bounds.y);
  return canvas.toDataURL("image/jpeg", .9);
}

// Sample along the sloping top and bottom edges of the handwritten area.
export function straighten(pixels, corners) {
  const [tl, tr, br, bl] = corners;
  const width = 800;
  const height = Math.max(1, Math.round(width * pixels.height * (bl.y + br.y - tl.y - tr.y)
    / (pixels.width * (tr.x + br.x - tl.x - bl.x))));
  const result = new ImageData(width, Math.min(height, 2200));
  const interpolate = (a, b, t) => a + (b - a) * t;
  for (let y = 0; y < result.height; y++) {
    const t = y / result.height;
    const left = interpolate(tl.x, bl.x, t);
    const right = interpolate(tr.x, br.x, t);
    const top = interpolate(tl.y, bl.y, t);
    const bottom = interpolate(tr.y, br.y, t);
    for (let x = 0; x < width; x++) {
      const u = x / width;
      const px = Math.floor(interpolate(left, right, u) * (pixels.width - 1));
      const py = Math.floor(interpolate(top, bottom, u) * (pixels.height - 1));
      const offset = 4 * (py * pixels.width + px);
      const target = 4 * (y * width + x);
      const gray = (pixels.data[offset] + pixels.data[offset + 1] + pixels.data[offset + 2]) / 3;
      result.data.fill(gray, target, target + 3);
      result.data[target + 3] = 255;
    }
  }
  return result;
}

export function lineBreaks(image) {
  const { width, height, data } = image;
  const rules = [];
  for (let y = 0; y < height; y++) {
    let dark = 0;
    for (let x = 0; x < width; x += 4) {
      const offset = (y * width + x) * 4;
      const above = data[Math.max(0, offset - width * 16)];
      const below = data[Math.min(data.length - 4, offset + width * 16)];
      if (data[offset] + 18 < Math.min(above, below)) dark++;
    }
    if (dark < width * .035) continue;
    const last = rules[rules.length - 1];
    if (!last || y - last.y > height / 27) rules.push({ y, dark });
    else if (last.dark < dark) Object.assign(last, { y, dark });
  }
  const positions = rules.map(rule => rule.y);
  const gaps = positions.slice(1).map((y, index) => y - positions[index]).sort((a, b) => a - b);
  const margin = (gaps[Math.floor(gaps.length / 2)] || height / 10) * .55;
  return positions.filter(y => y > margin && y < height - margin).slice(0, 29);
}

export function ticketLines(image, count, breaks) {
  const { width, height, data } = image;
  return Array.from({ length: count }, (_, index) => {
    const useRules = breaks.length + 1 === count;
    const start = useRules ? breaks[index - 1] || 0 : Math.round(height * index / count);
    const end = useRules ? breaks[index] || height : Math.round(height * (index + 1) / count);
    const line = new ImageData(width, end - start + 16);
    line.data.fill(255);
    line.data.set(data.subarray(start * width * 4, end * width * 4), width * 32);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = line.height;
    canvas.getContext("2d").putImageData(line, 0, 0);
    for (let i = 0; i < line.data.length; i += 4) {
      const gray = line.data[i];
      line.data.fill(gray > 110 ? 255 : gray * 2, i, i + 3);
    }
    return { line, preview: canvas.toDataURL("image/jpeg") };
  });
}
