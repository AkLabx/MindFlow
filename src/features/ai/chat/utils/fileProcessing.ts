export const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5 MB per file
export const MAX_TOTAL_ATTACHMENT_BYTES = 7 * 1024 * 1024; // 7 MB combined decoded binary cap per message (~9.3 MB base64)
export const MAX_IMAGE_SIZE = 5 * 1024 * 1024; // 5 MB per image
export const MAX_AUDIO_SIZE = 4.5 * 1024 * 1024; // 4.5 MB per voice recording (~6 MB base64)
export const MAX_ATTACHMENTS_PER_MESSAGE = 5;
export const MAX_AUDIO_DURATION_SEC = 120;

export const ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

export const ALLOWED_AUDIO_MIMES = new Set([
  'audio/webm',
  'audio/mp4',
  'audio/ogg',
  'audio/wav',
  'audio/aac',
  'audio/mpeg',
  'audio/mp3',
  'audio/x-m4a',
]);

export const PREFERRED_CHAT_AUDIO_MIMES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/ogg;codecs=opus',
  'audio/mp4',
  'audio/aac',
  'audio/wav',
] as const;

export interface ProcessedDocument {
  name: string;
  mimeType: string;
  data: string;
  isText: boolean;
  sizeBytes?: number;
}

export interface ProcessedImage {
  name: string;
  mimeType: string;
  dataUrl: string;
  sizeBytes: number;
}

export function sanitizeUploadedFileName(rawName: string): string {
  const cleaned = (rawName || 'attachment').replace(/[\u0000-\u001F\u007F]/g, '').trim();
  return cleaned.slice(0, 120) || 'attachment';
}

export function formatFileSize(bytes?: number): string {
  if (!Number.isFinite(bytes) || !bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function estimateBase64Bytes(base64: string): number {
  if (!base64) return 0;
  const trimmed = base64.trim();
  const padding = trimmed.endsWith('==') ? 2 : trimmed.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((trimmed.length * 3) / 4) - padding);
}

/**
 * Strips codec parameters (e.g. `audio/webm;codecs=opus` -> `audio/webm`) and normalizes
 * aliases so Gemini `inlineData.mimeType` accepts voice recordings across browsers & WebViews.
 */
export function normalizeAudioMimeType(rawMime: string): string {
  const base = (rawMime || '').split(';')[0].trim().toLowerCase();
  if (base === 'audio/mp3') return 'audio/mpeg';
  if (base === 'audio/x-m4a' || base === 'audio/m4a') return 'audio/mp4';
  if (ALLOWED_AUDIO_MIMES.has(base)) return base;
  return 'audio/webm';
}

export function pickSupportedChatAudioMimeType(): string {
  if (
    typeof MediaRecorder === 'undefined' ||
    typeof MediaRecorder.isTypeSupported !== 'function'
  ) {
    return '';
  }
  for (const mime of PREFERRED_CHAT_AUDIO_MIMES) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) {
        return mime;
      }
    } catch {
      // Ignore browser probe quirks
    }
  }
  return '';
}

export function getDocumentBadgeLabel(doc: Pick<ProcessedDocument, 'name' | 'mimeType'>): string {
  const lowerName = (doc.name || '').toLowerCase();
  if (doc.mimeType === 'application/pdf' || lowerName.endsWith('.pdf')) return 'PDF';
  if (lowerName.endsWith('.docx')) return 'DOCX';
  return 'TXT';
}

function extractBase64Payload(dataUrl: unknown, fileName: string): string {
  if (typeof dataUrl !== 'string') {
    throw new Error(`Could not read data from ${fileName}.`);
  }
  const commaIdx = dataUrl.indexOf(',');
  const payload = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1).trim() : '';
  if (!payload) {
    throw new Error(`${fileName} appears to be empty or unreadable.`);
  }
  return payload;
}

function inferImageMimeType(file: File): string | null {
  const rawType = (file.type || '').split(';')[0].trim().toLowerCase();
  if (rawType === 'image/jpg') return 'image/jpeg';
  if (ALLOWED_IMAGE_MIMES.has(rawType)) return rawType;

  const lowerName = (file.name || '').toLowerCase();
  if (lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')) return 'image/jpeg';
  if (lowerName.endsWith('.png')) return 'image/png';
  if (lowerName.endsWith('.webp')) return 'image/webp';
  if (lowerName.endsWith('.gif')) return 'image/gif';
  return null;
}

export const processImageFile = async (file: File): Promise<ProcessedImage> => {
  const safeName = sanitizeUploadedFileName(file.name);
  if (file.size === 0) {
    throw new Error(`Image "${safeName}" is empty.`);
  }
  if (file.size > MAX_IMAGE_SIZE) {
    throw new Error(`Image "${safeName}" exceeds the ${formatFileSize(MAX_IMAGE_SIZE)} limit.`);
  }

  const mimeType = inferImageMimeType(file);
  if (!mimeType) {
    throw new Error(`Unsupported image format for "${safeName}". Please use JPG, PNG, WebP, or GIF.`);
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`Failed to read image "${safeName}".`));
    reader.onloadend = () => {
      try {
        const base64 = extractBase64Payload(reader.result, safeName);
        resolve({
          name: safeName,
          mimeType,
          dataUrl: `data:${mimeType};base64,${base64}`,
          sizeBytes: file.size,
        });
      } catch (err) {
        reject(err instanceof Error ? err : new Error(`Failed to process image "${safeName}".`));
      }
    };
    reader.readAsDataURL(file);
  });
};

export const processFile = async (file: File): Promise<ProcessedDocument> => {
  const safeName = sanitizeUploadedFileName(file.name);
  const lowerName = safeName.toLowerCase();
  const normalizedType = (file.type || '').split(';')[0].trim().toLowerCase();

  if (file.size === 0) {
    throw new Error(`File "${safeName}" is empty.`);
  }
  if (file.size > MAX_FILE_SIZE) {
    throw new Error(`File "${safeName}" exceeds the ${formatFileSize(MAX_FILE_SIZE)} limit.`);
  }

  const isPdf =
    normalizedType === 'application/pdf' ||
    ((normalizedType === '' || normalizedType === 'application/octet-stream') &&
      lowerName.endsWith('.pdf')) ||
    lowerName.endsWith('.pdf');

  const isDocx =
    normalizedType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    lowerName.endsWith('.docx');

  const isTxt =
    normalizedType === 'text/plain' ||
    normalizedType === 'text/markdown' ||
    lowerName.endsWith('.txt') ||
    lowerName.endsWith('.md');

  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onerror = () => {
      reject(new Error(`Failed to read file "${safeName}".`));
    };

    if (isPdf) {
      reader.onloadend = () => {
        try {
          const base64String = extractBase64Payload(reader.result, safeName);
          resolve({
            name: safeName,
            mimeType: 'application/pdf',
            data: base64String,
            isText: false,
            sizeBytes: file.size,
          });
        } catch (err) {
          reject(err instanceof Error ? err : new Error(`Failed to read PDF "${safeName}".`));
        }
      };
      reader.readAsDataURL(file);
    } else if (isDocx) {
      reader.onloadend = async () => {
        try {
          const arrayBuffer = reader.result as ArrayBuffer;
          const mammothModule = await import('mammoth');
          const mammoth = mammothModule.default ?? mammothModule;
          const result = await mammoth.extractRawText({ arrayBuffer });
          const textValue = (result.value || '').trim();
          if (!textValue) {
            reject(new Error(`No readable text found in "${safeName}".`));
            return;
          }
          resolve({
            name: safeName,
            mimeType: 'text/plain',
            data: textValue,
            isText: true,
            sizeBytes: file.size,
          });
        } catch (error) {
          reject(new Error(`Failed to extract text from DOCX "${safeName}": ${error}`));
        }
      };
      reader.readAsArrayBuffer(file);
    } else if (isTxt) {
      reader.onloadend = () => {
        const textValue = typeof reader.result === 'string' ? reader.result : '';
        if (!textValue.trim()) {
          reject(new Error(`File "${safeName}" has no readable text.`));
          return;
        }
        resolve({
          name: safeName,
          mimeType: 'text/plain',
          data: textValue,
          isText: true,
          sizeBytes: file.size,
        });
      };
      reader.readAsText(file);
    } else {
      reject(
        new Error(
          `Unsupported file type for "${safeName}". Please upload a PDF, DOCX, TXT, or Markdown file.`
        )
      );
    }
  });
};
