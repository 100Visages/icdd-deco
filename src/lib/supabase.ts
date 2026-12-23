import { createClient } from '@supabase/supabase-js';

// Configuration Supabase publique (URL et clé publishable uniquement — jamais de clé service_role côté client)
const envSupabaseUrl =
  typeof import.meta !== 'undefined' && import.meta.env
    ? import.meta.env.VITE_SUPABASE_URL
    : undefined;
const envSupabasePublishableKey =
  typeof import.meta !== 'undefined' && import.meta.env
    ? import.meta.env.VITE_SUPABASE_ANON_KEY || import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
    : undefined;

export const SUPABASE_URL = (
  envSupabaseUrl || 'https://pjlwrlgldidpjpoffbuk.supabase.co'
).trim();
export const SUPABASE_PUBLISHABLE_KEY = (
  envSupabasePublishableKey || 'sb_publishable_LIgGGNCovv5qH_cYaVnM1A_RQpygbAR'
).trim();

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
});

/**
 * Upload a file directly to a Supabase private bucket using a server-issued signed upload token.
 * Never falls back to Base64 or public URLs.
 */
export async function uploadSignedFileToSupabase(params: {
  bucket: string;
  objectPath: string;
  token: string;
  file: File;
}): Promise<{ bucket: string; objectPath: string }> {
  const { data, error } = await supabase.storage
    .from(params.bucket)
    .uploadToSignedUrl(params.objectPath, params.token, params.file, {
      contentType: params.file.type || 'application/octet-stream',
    });

  if (error || !data?.path) {
    throw new Error(error?.message || 'Échec du téléversement signé vers le stockage privé.');
  }
  return { bucket: params.bucket, objectPath: data.path };
}

const KNOWN_PUBLIC_BUCKETS = [
  'icdd-storage',
  'icdd-public',
  'images',
  'shop',
  'avatars',
  'public',
  'media',
];

// Cache Supabase bucket probe so uploads don't stall on repeated 404s,
// while NOT relying solely on listBuckets() (publishable keys often get [] from RLS).
let cachedBucketProbe: {
  checked: boolean;
  activeBucket: string | null;
  available: string[];
  allMissing: boolean;
} = {
  checked: false,
  activeBucket: null,
  available: [],
  allMissing: false,
};

export function resetSupabaseBucketCache(): void {
  cachedBucketProbe = { checked: false, activeBucket: null, available: [], allMissing: false };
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
    reader.onerror = () => reject(new Error('Impossible de lire ce fichier image.'));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () =>
      reject(new Error('Format image non pris en charge par le navigateur (essayez JPG, PNG ou WEBP).'));
    img.src = src;
  });
}

/**
 * Resize and compress an image client-side using universal JPEG encoding so that
 * large smartphone photos always compress quickly and fit safely inside Firestore documents.
 */
async function compressImageToDataUrl(
  file: File,
  maxDim: number = 1200,
  maxDataUrlBytes: number = 170 * 1024
): Promise<{ dataUrl: string; byteSize: number }> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    throw new Error('Compression image indisponible dans cet environnement.');
  }

  let objectUrl: string | null = null;
  let img: HTMLImageElement;
  try {
    objectUrl = URL.createObjectURL(file);
    img = await loadImageElement(objectUrl);
  } catch {
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
      objectUrl = null;
    }
    const rawDataUrl = await readFileAsDataUrl(file);
    img = await loadImageElement(rawDataUrl);
  }

  try {
    const naturalW = img.naturalWidth || img.width || maxDim;
    const naturalH = img.naturalHeight || img.height || maxDim;
    const baseMaxDim = Math.min(maxDim, Math.max(naturalW, naturalH));
    const attempts: Array<{ dim: number; quality: number }> = [
      { dim: baseMaxDim, quality: 0.8 },
      { dim: Math.min(baseMaxDim, 1080), quality: 0.7 },
      { dim: Math.min(baseMaxDim, 960), quality: 0.62 },
      { dim: Math.min(baseMaxDim, 800), quality: 0.56 },
      { dim: Math.min(baseMaxDim, 640), quality: 0.48 },
      { dim: Math.min(baseMaxDim, 480), quality: 0.42 },
    ];

    let lastResult = '';
    for (const step of attempts) {
      const scale = Math.min(1, step.dim / Math.max(naturalW, naturalH));
      const targetW = Math.max(1, Math.round(naturalW * scale));
      const targetH = Math.max(1, Math.round(naturalH * scale));
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Impossible d’initialiser la compression canvas.');
      }
      // Fill white background before JPEG export so transparent PNGs never turn black
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, targetW, targetH);
      ctx.drawImage(img, 0, 0, targetW, targetH);
      const candidate = canvas.toDataURL('image/jpeg', step.quality);
      lastResult = candidate;
      if (candidate.length <= maxDataUrlBytes) {
        return { dataUrl: candidate, byteSize: candidate.length };
      }
    }

    if (lastResult && lastResult.length <= 240 * 1024) {
      return { dataUrl: lastResult, byteSize: lastResult.length };
    }
    throw new Error(
      `Image trop complexe après compression (${Math.round(lastResult.length / 1024)} Ko). Choisissez une photo plus simple ou plus petite.`
    );
  } finally {
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

/**
 * Upload a file directly to Supabase Storage when a public bucket is actually available.
 * If no public bucket exists (cached after the first check so uploads stay instant),
 * images are immediately resized/compressed to a compact JPEG Data URL safe for Firestore.
 */
export async function uploadFileToSupabase(
  file: File,
  preferredBucket: string = 'icdd-storage',
  folder: string = 'media',
  allowedBuckets?: string[],
  options?: {
    disallowBase64Fallback?: boolean;
    maxFallbackDim?: number;
    maxFallbackBytes?: number;
  }
): Promise<{
  url: string;
  source: 'supabase' | 'fallback';
  bucket?: string;
  objectPath?: string;
  byteSize?: number;
  fallbackReason?: string;
}> {
  const MAX_RAW_FALLBACK_BYTES = 180 * 1024;
  const fileExt = file.name.split('.').pop()?.toLowerCase() || 'jpg';
  const cleanName = file.name.replace(/[^a-zA-Z0-9]/g, '_').substring(0, 30);
  const fileName = `${folder}/${Date.now()}_${cleanName}.${fileExt}`;

  const requestedBuckets =
    allowedBuckets && allowedBuckets.length > 0
      ? allowedBuckets
      : [preferredBucket, ...KNOWN_PUBLIC_BUCKETS];
  const uniqueRequested = Array.from(new Set(requestedBuckets)).filter((b) => b !== 'musala-private');

  // If we already proved all candidate buckets returned 404 in this session, skip the repeat wait.
  // Note: we intentionally do NOT short-circuit when listBuckets() returns [] because Supabase
  // hides storage.buckets from anon/publishable keys via RLS even when a public bucket exists.
  let lastUploadError = '';
  const candidateBuckets = cachedBucketProbe.allMissing
    ? []
    : cachedBucketProbe.activeBucket && uniqueRequested.includes(cachedBucketProbe.activeBucket)
    ? [cachedBucketProbe.activeBucket, ...uniqueRequested.filter((b) => b !== cachedBucketProbe.activeBucket)]
    : cachedBucketProbe.available.length > 0
    ? uniqueRequested.filter((b) => cachedBucketProbe.available.includes(b))
    : uniqueRequested;

  let onlyNotFound = candidateBuckets.length > 0;

  for (const bucketName of candidateBuckets) {
    try {
      const { data, error } = await supabase.storage
        .from(bucketName)
        .upload(fileName, file, {
          cacheControl: '3600',
          upsert: true,
          contentType: file.type || 'image/jpeg',
        });

      if (!error && data?.path) {
        cachedBucketProbe = {
          checked: true,
          activeBucket: bucketName,
          available: Array.from(new Set([...cachedBucketProbe.available, bucketName])),
          allMissing: false,
        };
        const { data: publicData } = supabase.storage
          .from(bucketName)
          .getPublicUrl(data.path);

        if (publicData?.publicUrl) {
          return {
            url: publicData.publicUrl,
            source: 'supabase',
            bucket: bucketName,
            objectPath: data.path,
            byteSize: file.size,
          };
        }
      } else if (error?.message) {
        lastUploadError = error.message;
        const msgLower = error.message.toLowerCase();
        if (!msgLower.includes('bucket not found') && !msgLower.includes('not found')) {
          onlyNotFound = false;
        }
      }
    } catch (err) {
      onlyNotFound = false;
      lastUploadError = err instanceof Error ? err.message : 'Erreur réseau Supabase';
    }
  }

  if (candidateBuckets.length > 0 && onlyNotFound) {
    cachedBucketProbe = {
      checked: true,
      activeBucket: null,
      available: [],
      allMissing: true,
    };
  }

  if (options?.disallowBase64Fallback) {
    throw new Error(
      `Aucun bucket Supabase public disponible (${lastUploadError || 'Bucket not found'}).`
    );
  }

  const isImage =
    file.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|bmp|avif)$/i.test(file.name);
  if (isImage) {
    const compressed = await compressImageToDataUrl(
      file,
      options?.maxFallbackDim ?? 1200,
      options?.maxFallbackBytes ?? 170 * 1024
    );
    return {
      url: compressed.dataUrl,
      source: 'fallback',
      byteSize: compressed.byteSize,
      fallbackReason: lastUploadError || 'Bucket Supabase non configuré',
    };
  }

  if (file.size > MAX_RAW_FALLBACK_BYTES) {
    throw new Error(
      `Aucun bucket Supabase actif (${lastUploadError || 'Bucket not found'}) et fichier non-image trop volumineux (${Math.round(file.size / 1024)} Ko > 180 Ko).`
    );
  }

  const dataUrl = await readFileAsDataUrl(file);
  return {
    url: dataUrl,
    source: 'fallback',
    byteSize: dataUrl.length,
    fallbackReason: lastUploadError || 'Bucket Supabase non configuré',
  };
}

export async function checkSupabaseStorageConnection(): Promise<{
  connected: boolean;
  hasUploadableBucket: boolean;
  buckets: string[];
  message: string;
}> {
  try {
    const { data, error } = await supabase.storage.listBuckets();
    if (error) {
      return {
        connected: true,
        hasUploadableBucket: Boolean(cachedBucketProbe.activeBucket),
        buckets: cachedBucketProbe.activeBucket ? [cachedBucketProbe.activeBucket] : [],
        message: 'Supabase joignable — la liste des buckets est masquée par sécurité (normal avec une clé publique). L’envoi sera tenté sur icdd-storage dès l’import.',
      };
    }
    const bucketNames = data ? data.map((b) => b.name) : [];
    const hasListedBucket = bucketNames.some((b) => KNOWN_PUBLIC_BUCKETS.includes(b));
    if (hasListedBucket) {
      const firstActive = bucketNames.find((b) => KNOWN_PUBLIC_BUCKETS.includes(b)) || null;
      cachedBucketProbe = {
        checked: true,
        activeBucket: firstActive,
        available: bucketNames,
        allMissing: false,
      };
    }
    const hasUploadableBucket = hasListedBucket || Boolean(cachedBucketProbe.activeBucket);
    return {
      connected: true,
      hasUploadableBucket,
      buckets: bucketNames.length > 0 ? bucketNames : cachedBucketProbe.activeBucket ? [cachedBucketProbe.activeBucket] : [],
      message: hasListedBucket
        ? `${bucketNames.length} bucket(s) Supabase actif(s) (${bucketNames.join(', ')}).`
        : cachedBucketProbe.activeBucket
        ? `Bucket Supabase actif : ${cachedBucketProbe.activeBucket}.`
        : 'Aucun bucket public visible (icdd-storage absent ou masqué par RLS). L’app essaie d’abord Supabase puis compresse en JPEG (Firestore) en secours.',
    };
  } catch (err: any) {
    return {
      connected: false,
      hasUploadableBucket: false,
      buckets: [],
      message: err?.message || 'Erreur de connexion Supabase',
    };
  }
}

/**
 * Resizes and compresses a profile image client-side (max 512px, JPEG/WEBP)
 * so uploads stay fast on Supabase Storage and well under Firestore's 500 KB fallback cap.
 */
async function compressAvatarImage(file: File): Promise<File> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return file;
  }
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const maxDim = 512;
        const scale = Math.min(1, maxDim / Math.max(img.width || maxDim, img.height || maxDim));
        const targetW = Math.max(1, Math.round((img.width || maxDim) * scale));
        const targetH = Math.max(1, Math.round((img.height || maxDim) * scale));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          resolve(file);
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);
        const outType = file.type === 'image/webp' ? 'image/webp' : 'image/jpeg';
        const ext = outType === 'image/webp' ? 'webp' : 'jpg';
        canvas.toBlob(
          (blob) => {
            URL.revokeObjectURL(objectUrl);
            if (!blob || blob.size >= file.size) {
              resolve(file);
              return;
            }
            const base = file.name.replace(/\.[^.]+$/, '') || 'avatar';
            resolve(new File([blob], `${base}.${ext}`, { type: outType }));
          },
          outType,
          0.84
        );
      } catch {
        URL.revokeObjectURL(objectUrl);
        resolve(file);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };
    img.src = objectUrl;
  });
}

/**
 * Dedicated profile photo uploader bound to a Firebase Auth UID (`avatars/{uid}/...`).
 * Enforces strict MIME (JPG, PNG, WEBP) and size (2 Mo max) checks before compressing & uploading.
 */
export async function uploadUserAvatar(
  file: File,
  uid: string
): Promise<{ url: string; source: 'supabase' | 'fallback'; bucket?: string; objectPath: string }> {
  if (!uid || !/^[a-zA-Z0-9_-]{1,128}$/.test(uid)) {
    throw new Error('Identifiant utilisateur invalide pour le téléversement.');
  }
  const { validateAvatarFile } = await import('../utils/profileAccess');
  const check = validateAvatarFile(file);
  if (!check.ok) {
    throw new Error(check.error);
  }

  const optimizedFile = await compressAvatarImage(file);
  const cleanUidFolder = `avatars/${uid}`;
  const res = await uploadFileToSupabase(optimizedFile, 'avatars', cleanUidFolder, ['avatars', 'icdd-storage']);
  return {
    url: res.url,
    source: res.source,
    bucket: res.bucket,
    objectPath: res.objectPath || '',
  };
}
