import { supabase, SUPABASE_URL } from '../lib/supabase';
import {
  requestOwnAvatarDeletion,
  requestPhysicalMediaDeletion,
  requestSignedMediaReadUrl,
  requestSignedPrivateUploadUrl,
} from '../utils/clientPortalService';

/**
 * Single centralized bucket for all public ICDD media assets on Supabase Storage.
 * Private confidential documents use `musala-private` via signed Cloud Function URLs.
 */
export const PUBLIC_MEDIA_BUCKET = 'icdd-storage';
export const PRIVATE_MEDIA_BUCKET = 'musala-private';

export type MediaVisibility = 'public' | 'private';

export interface MediaPreset {
  maxDim: number;
  quality: number;
  maxBytes: number;
  allowedMimeTypes?: string[];
}

export const MEDIA_PRESETS: Record<'hero' | 'slide' | 'catalog' | 'avatar' | 'report' | 'document', MediaPreset> = {
  hero: {
    maxDim: 1600,
    quality: 0.84,
    maxBytes: 5 * 1024 * 1024,
    allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'],
  },
  slide: {
    maxDim: 1600,
    quality: 0.82,
    maxBytes: 5 * 1024 * 1024,
    allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'],
  },
  catalog: {
    maxDim: 1400,
    quality: 0.82,
    maxBytes: 5 * 1024 * 1024,
    allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'],
  },
  avatar: {
    maxDim: 512,
    quality: 0.84,
    maxBytes: 2 * 1024 * 1024,
    allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
  },
  report: {
    maxDim: 1400,
    quality: 0.8,
    maxBytes: 5 * 1024 * 1024,
    allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
  },
  document: {
    maxDim: 1600,
    quality: 0.84,
    maxBytes: 5 * 1024 * 1024,
    allowedMimeTypes: [
      'image/jpeg',
      'image/png',
      'image/webp',
      'image/gif',
      'application/pdf',
    ],
  },
};

export interface MediaRef {
  url: string;
  bucket: string;
  path: string;
  mimeType: string;
  sizeBytes: number;
  width?: number;
  height?: number;
  visibility: MediaVisibility;
  updatedAt: number;
}

const DEFAULT_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

function sanitizeSegment(raw: string): string {
  return (raw || 'media')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9/_-]+/g, '-')
    .replace(/\.{2,}/g, '-')
    .replace(/^\/+|\/+$/g, '')
    .replace(/\/{2,}/g, '/')
    .slice(0, 120) || 'media';
}

function uniqueId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().slice(0, 12);
  }
  return Math.random().toString(36).slice(2, 14);
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && reader.result.length > 0) {
        resolve(reader.result);
      } else {
        reject(new Error('Le fichier sélectionné est vide ou illisible.'));
      }
    };
    reader.onerror = () => reject(new Error('Impossible de lire le fichier sélectionné.'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () =>
      reject(new Error('Format image non pris en charge par le navigateur (essayez JPG, PNG ou WEBP).'));
    img.src = src;
  });
}

export function validateImage(
  file: File,
  options?: { maxBytes?: number; allowedMimeTypes?: string[] }
): { ok: boolean; error?: string } {
  if (!file || file.size <= 0) {
    return { ok: false, error: 'Le fichier sélectionné est vide.' };
  }
  const maxBytes = options?.maxBytes ?? 5 * 1024 * 1024;
  if (file.size > maxBytes) {
    return {
      ok: false,
      error: `Fichier trop volumineux (${(file.size / (1024 * 1024)).toFixed(1)} Mo > ${(maxBytes / (1024 * 1024)).toFixed(0)} Mo max).`,
    };
  }
  const allowed = options?.allowedMimeTypes ?? DEFAULT_IMAGE_MIME_TYPES;
  const inferredMime = file.type || '';
  const hasAllowedExt = /\.(jpe?g|png|webp|gif|pdf)$/i.test(file.name);
  if (inferredMime && !allowed.includes(inferredMime)) {
    return {
      ok: false,
      error: `Format non autorisé (${inferredMime}). Formats acceptés : JPG, PNG, WEBP${allowed.includes('application/pdf') ? ', PDF' : ''}.`,
    };
  }
  if (!inferredMime && !hasAllowedExt) {
    return { ok: false, error: 'Extension de fichier non reconnue (essayez JPG, PNG ou WEBP).' };
  }
  return { ok: true };
}

/**
 * Compresses an image client-side into a binary `File` (WebP or JPEG) ready for Supabase Storage.
 * Never returns a Base64 data URL.
 */
export async function compressImage(
  file: File,
  preset: MediaPreset = MEDIA_PRESETS.catalog
): Promise<{ file: File; width?: number; height?: number }> {
  const isCompressibleImage =
    (file.type.startsWith('image/') && file.type !== 'image/gif') ||
    (!file.type && /\.(jpe?g|png|webp)$/i.test(file.name));

  if (!isCompressibleImage || typeof document === 'undefined' || typeof Image === 'undefined') {
    return { file };
  }

  let objectUrl: string | null = null;
  let img: HTMLImageElement;
  try {
    objectUrl = URL.createObjectURL(file);
    img = await loadImage(objectUrl);
  } catch {
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
      objectUrl = null;
    }
    const rawUrl = await readFileAsDataUrl(file);
    img = await loadImage(rawUrl);
  }

  try {
    const srcW = img.naturalWidth || img.width || preset.maxDim;
    const srcH = img.naturalHeight || img.height || preset.maxDim;
    const scale = Math.min(1, preset.maxDim / Math.max(srcW, srcH));
    const width = Math.max(1, Math.round(srcW * scale));
    const height = Math.max(1, Math.round(srcH * scale));

    // Skip re-encoding if already small and within bounds
    if (scale === 1 && file.size <= 350 * 1024 && (file.type === 'image/jpeg' || file.type === 'image/webp')) {
      return { file, width: srcW, height: srcH };
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { file, width: srcW, height: srcH };
    }

    const outType: 'image/jpeg' | 'image/webp' =
      file.type === 'image/webp' ? 'image/webp' : 'image/jpeg';
    const ext = outType === 'image/webp' ? 'webp' : 'jpg';

    if (outType === 'image/jpeg') {
      // Avoid black background on transparent PNGs exported to JPEG
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);
    }
    ctx.drawImage(img, 0, 0, width, height);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), outType, preset.quality)
    );
    if (!blob || (scale === 1 && blob.size >= file.size)) {
      return { file, width: srcW, height: srcH };
    }

    const baseName = (file.name.replace(/\.[^.]+$/, '') || 'image')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 40);
    return {
      file: new File([blob], `${baseName}.${ext}`, { type: outType }),
      width,
      height,
    };
  } finally {
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

/**
 * Uploads a public image/media directly to Supabase Storage (`icdd-storage`).
 * Strictly fail-closed: throws a clear French error on failure — NEVER falls back to Base64 in Firestore.
 */
export async function uploadImage(params: {
  file: File;
  folder: string;
  preset?: MediaPreset;
  bucket?: string;
}): Promise<MediaRef> {
  const preset = params.preset ?? MEDIA_PRESETS.catalog;
  const check = validateImage(params.file, {
    maxBytes: preset.maxBytes,
    allowedMimeTypes: preset.allowedMimeTypes,
  });
  if (!check.ok) {
    throw new Error(check.error || 'Fichier image invalide.');
  }

  const compressed = await compressImage(params.file, preset);
  const bucket = PUBLIC_MEDIA_BUCKET; // Unified public bucket on Supabase Storage
  const safeFolder = sanitizeSegment(params.folder);
  const ext =
    compressed.file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') ||
    (compressed.file.type === 'image/png' ? 'png' : compressed.file.type === 'image/webp' ? 'webp' : 'jpg');
  const objectPath = `${safeFolder}/${Date.now()}_${uniqueId()}.${ext}`;

  const { data, error } = await supabase.storage
    .from(bucket)
    .upload(objectPath, compressed.file, {
      cacheControl: '31536000',
      upsert: false,
      contentType: compressed.file.type || 'image/jpeg',
    });

  if (error || !data?.path) {
    const reason = error?.message || 'Erreur réseau Supabase Storage';
    throw new Error(
      `Échec de l’envoi sur Supabase Storage (${bucket}) : ${reason}. Aucune donnée n’a été enregistrée dans Firestore.`
    );
  }

  const { data: pub } = supabase.storage.from(bucket).getPublicUrl(data.path);
  const url = pub?.publicUrl || `${SUPABASE_URL}/storage/v1/object/public/${bucket}/${data.path}`;

  return {
    url,
    bucket,
    path: data.path,
    mimeType: compressed.file.type || 'image/jpeg',
    sizeBytes: compressed.file.size,
    width: compressed.width,
    height: compressed.height,
    visibility: 'public',
    updatedAt: Date.now(),
  };
}

/**
 * Converts a legacy Base64 data URL (e.g. `data:image/jpeg;base64,...`) into a binary File
 * so it can be migrated transparently into Supabase Storage (`icdd-storage`).
 */
export function dataUrlToFile(dataUrl: string, baseName = 'migrated-image'): File {
  const trimmed = (dataUrl || '').trim();
  const match = /^data:([^;,]+);base64,(.+)$/s.exec(trimmed);
  if (!match) {
    throw new Error('Format Base64 invalide.');
  }
  const mimeType = match[1].toLowerCase();
  const b64 = match[2].replace(/\s+/g, '');
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const ext =
    mimeType === 'image/png'
      ? 'png'
      : mimeType === 'image/webp'
      ? 'webp'
      : mimeType === 'image/gif'
      ? 'gif'
      : 'jpg';
  const safeBase = baseName.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48) || 'migrated-image';
  return new File([bytes], `${safeBase}.${ext}`, { type: mimeType });
}

/**
 * Automatically converts a legacy Base64 image data URL and uploads it to Supabase Storage (`icdd-storage`).
 */
export async function uploadDataUrlToSupabase(params: {
  dataUrl: string;
  folder: string;
  baseName?: string;
  preset?: MediaPreset;
}): Promise<MediaRef> {
  const file = dataUrlToFile(params.dataUrl, params.baseName || 'migrated-image');
  return uploadImage({
    file,
    folder: params.folder,
    preset: params.preset ?? MEDIA_PRESETS.hero,
  });
}

/**
 * Uploads a private confidential document to `musala-private` via a server-issued signed token.
 * Strictly fail-closed when the backend API URL is missing.
 */
export async function uploadPrivateMedia(params: {
  file: File;
  projectId: string;
  visibility: string;
  idToken: string;
}): Promise<MediaRef> {
  const signed = await requestSignedPrivateUploadUrl({
    projectId: params.projectId,
    fileName: params.file.name,
    contentType: params.file.type || 'application/octet-stream',
    visibility: params.visibility,
    idToken: params.idToken,
  });

  const { data, error } = await supabase.storage
    .from(signed.bucket)
    .uploadToSignedUrl(signed.objectPath, signed.token, params.file, {
      contentType: params.file.type || 'application/octet-stream',
    });

  if (error || !data?.path) {
    throw new Error(error?.message || 'Échec du téléversement signé vers musala-private.');
  }

  return {
    url: '',
    bucket: signed.bucket,
    path: data.path,
    mimeType: params.file.type || 'application/octet-stream',
    sizeBytes: params.file.size,
    visibility: 'private',
    updatedAt: Date.now(),
  };
}

/**
 * Replaces an existing image safely: uploads the new file first, calls `persistFn`,
 * and optionally triggers physical cleanup of the previous file via backend if configured.
 */
export async function replaceImage(params: {
  file: File;
  folder: string;
  preset?: MediaPreset;
  previousUrl?: string;
  previousPath?: string;
  idToken?: string;
  isAvatar?: boolean;
  persistFn: (nextRef: MediaRef) => Promise<void>;
}): Promise<MediaRef> {
  const nextRef = await uploadImage({
    file: params.file,
    folder: params.folder,
    preset: params.preset,
  });
  await params.persistFn(nextRef);

  if (params.previousUrl && params.previousUrl !== nextRef.url && params.idToken) {
    try {
      if (params.isAvatar) {
        await requestOwnAvatarDeletion({
          url: params.previousUrl,
          objectPath: params.previousPath,
          idToken: params.idToken,
        });
      }
    } catch {
      // Non-blocking physical cleanup of previous avatar when backend is configured
    }
  }
  return nextRef;
}

export async function deleteImage(params: {
  mediaId: string;
  url?: string;
  bucket?: string;
  objectPath?: string;
  idToken: string;
}): Promise<{ deletedPhysically: boolean }> {
  return requestPhysicalMediaDeletion(params);
}

export async function getImageUrl(ref: {
  url?: string;
  visibility?: MediaVisibility;
  mediaId?: string;
  idToken?: string;
}): Promise<string> {
  if (ref.visibility === 'private') {
    if (!ref.mediaId || !ref.idToken) {
      throw new Error('Identifiant média ou jeton d’authentification manquant.');
    }
    const res = await requestSignedMediaReadUrl({
      mediaId: ref.mediaId,
      idToken: ref.idToken,
    });
    return res.signedUrl;
  }
  return ref.url || '';
}

export function getImageMetadata(ref: MediaRef) {
  return {
    url: ref.url,
    storageBucket: ref.bucket,
    storagePath: ref.path,
    mimeType: ref.mimeType,
    sizeBytes: ref.sizeBytes,
    visibility: ref.visibility,
  };
}
