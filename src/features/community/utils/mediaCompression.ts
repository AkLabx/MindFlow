/**
 * High-performance client-side image compression utility
 * Converts camera/gallery photos to optimized WebP format before network upload
 */

export interface CompressionResult {
  file: Blob;
  previewUrl: string;
  width: number;
  height: number;
  blurPreview?: string;
}

function generateMicroBlurPreview(canvasSource: HTMLCanvasElement, width: number, height: number): string | undefined {
  try {
    if (width <= 0 || height <= 0) return undefined;
    const tinyCanvas = document.createElement('canvas');
    const tinyW = 12;
    const tinyH = Math.max(8, Math.round((height / width) * tinyW));
    tinyCanvas.width = tinyW;
    tinyCanvas.height = tinyH;
    const tinyCtx = tinyCanvas.getContext('2d');
    if (!tinyCtx) return undefined;
    tinyCtx.drawImage(canvasSource, 0, 0, tinyW, tinyH);
    const dataUrl = tinyCanvas.toDataURL('image/webp', 0.3);
    return dataUrl && dataUrl.length <= 600 ? dataUrl : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Strips EXIF / GPS metadata from JPEG/PNG/WebP images via canvas re-encode.
 */
export async function stripImageExif(file: File | Blob): Promise<Blob> {
  if (!file.type || !file.type.startsWith('image/')) return file;
  try {
    const compressed = await compressImageToWebP(file as File, 1920, 1920, 0.9);
    URL.revokeObjectURL(compressed.previewUrl);
    return compressed.file;
  } catch {
    return file;
  }
}

export async function compressImageToWebP(
  file: File,
  maxWidth = 1920,
  maxHeight = 1920,
  quality = 0.82
): Promise<CompressionResult> {
  // If not an image, return original
  if (!file.type.startsWith('image/')) {
    return {
      file,
      previewUrl: URL.createObjectURL(file),
      width: 0,
      height: 0,
    };
  }

  return new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);

      let { width, height } = img;

      // Calculate aspect ratio scaling
      if (width > maxWidth || height > maxHeight) {
        if (width / height > maxWidth / maxHeight) {
          height = Math.round((height * maxWidth) / width);
          width = maxWidth;
        } else {
          width = Math.round((width * maxHeight) / height);
          height = maxHeight;
        }
      }

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;

      const ctx = canvas.getContext('2d');
      if (!ctx) {
        // Fallback to original if canvas context unavailable
        resolve({
          file,
          previewUrl: URL.createObjectURL(file),
          width: img.width,
          height: img.height,
        });
        return;
      }

      // Smooth downsampling
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, width, height);
      const blurPreview = generateMicroBlurPreview(canvas, width, height);

      // Export to high-efficiency WebP (supported by all modern browsers and Android WebView)
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            resolve({
              file,
              previewUrl: URL.createObjectURL(file),
              width,
              height,
              blurPreview,
            });
            return;
          }

          resolve({
            file: blob,
            previewUrl: URL.createObjectURL(blob),
            width,
            height,
            blurPreview,
          });
        },
        'image/webp',
        quality
      );
    };

    img.onerror = (err) => {
      URL.revokeObjectURL(objectUrl);
      reject(err);
    };

    img.src = objectUrl;
  });
}
