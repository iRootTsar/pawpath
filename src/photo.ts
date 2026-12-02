const TARGET_BYTES = 200 * 1024;
const LONG_EDGE = 800;

function decodedBytes(dataUrl: string): number {
  const comma = dataUrl.indexOf(',');
  const body = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
  const padding = body.endsWith('==') ? 2 : body.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((body.length * 3) / 4) - padding);
}

function loadImage(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not read that photo.'));
    };
    image.src = url;
  });
}

function render(canvas: HTMLCanvasElement, context: CanvasRenderingContext2D, image: HTMLImageElement, longEdge: number, quality: number): string {
  const longest = Math.max(image.width, image.height, 1);
  const scale = Math.min(1, longEdge / longest);
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', quality);
}

/**
 * JPEG data URL of about 200KB or less.
 * The long edge starts near 800px, then quality (and if needed the size) drops.
 */
export async function compressPhoto(file: Blob): Promise<string> {
  const image = await loadImage(file);
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Could not prepare that photo.');

  let longEdge = LONG_EDGE;
  let quality = 0.82;
  let url = render(canvas, context, image, longEdge, quality);
  while (decodedBytes(url) > TARGET_BYTES && quality > 0.46) {
    quality = Math.round((quality - 0.08) * 100) / 100;
    url = render(canvas, context, image, longEdge, quality);
  }
  while (decodedBytes(url) > TARGET_BYTES && longEdge > 360) {
    longEdge = Math.round(longEdge * 0.75);
    quality = 0.72;
    url = render(canvas, context, image, longEdge, quality);
    while (decodedBytes(url) > TARGET_BYTES && quality > 0.46) {
      quality = Math.round((quality - 0.08) * 100) / 100;
      url = render(canvas, context, image, longEdge, quality);
    }
  }
  return url;
}
