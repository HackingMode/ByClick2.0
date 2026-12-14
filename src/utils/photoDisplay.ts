export type PhotoDisplayMode = 'cover' | 'contain';

export const DEFAULT_MAX_PHOTO_BYTES = 5 * 1024 * 1024;

export interface PhotoValidationResult {
  valid: boolean;
  error: string | null;
}

export function normalizePhotoDisplayMode(mode: unknown, defaultMode: PhotoDisplayMode = 'contain'): PhotoDisplayMode {
  if (mode === 'cover' || mode === 'contain') {
    return mode;
  }
  return defaultMode;
}

export function validateSelectedImageFile(
  file: { type?: string; name?: string; size?: number } | null | undefined,
  maxBytes: number = DEFAULT_MAX_PHOTO_BYTES
): PhotoValidationResult {
  if (!file) {
    return { valid: false, error: 'Nenhum ficheiro seleccionado.' };
  }

  const mime = String(file.type || '').toLowerCase();
  const name = String(file.name || '').toLowerCase();
  const looksLikeImage =
    mime.startsWith('image/') ||
    /\.(png|jpe?g|webp|gif|bmp|avif|heic|heif)$/i.test(name);

  if (!looksLikeImage) {
    return { valid: false, error: 'Seleccione apenas uma imagem válida (JPG, PNG ou WebP).' };
  }

  if (typeof file.size === 'number' && file.size > maxBytes) {
    return { valid: false, error: 'A imagem deve ter no máximo 5 MB.' };
  }

  return { valid: true, error: null };
}

export function getPhotoFrameClasses(mode: PhotoDisplayMode, shape: 'circle' | 'rounded' = 'rounded'): {
  imgClass: string;
  frameShapeClass: string;
} {
  const safeMode = normalizePhotoDisplayMode(mode, 'contain');
  const imgClass = safeMode === 'contain' ? 'object-contain' : 'object-cover';
  const frameShapeClass =
    safeMode === 'cover' && shape === 'circle' ? 'rounded-full' : 'rounded-md';
  return { imgClass, frameShapeClass };
}
