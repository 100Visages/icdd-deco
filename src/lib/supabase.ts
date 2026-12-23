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

/**
 * Resize and compress an image client-side so that even large phone photos fit safely
 * inside Firestore documents when no public Supabase Storage bucket is provisioned.
 */
async function compressImageToDataUrl(
  file: File,
  maxDim: number = 1280,
  maxDataUrlBytes: number = 180 * 1024
): Promise<{ dataUrl: string; byteSize: number }> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    throw new Error('Compression image indisponible dans cet environnement.');
  }

  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      try {
        const naturalW = img.naturalWidth || img.width || maxDim;
        const naturalH = img.naturalHeight || img.height || maxDim;
        let currentMaxDim = Math.min(maxDim, Math.max(naturalW, naturalH));
        const attempts: Array<{ dim: number; quality: number; type: string }> = [
          { dim: currentMaxDim, quality: 0.8, type: 'image/webp' },
          { dim: currentMaxDim, quality: 0.65, type: 'image/webp' },
          { dim: Math.min(currentMaxDim, 1024), quality: 0.6, type: 'image/jpeg' },
          { dim: Math.min(currentMaxDim, 840), quality: 0.52, type: 'image/jpeg' },
          { dim: Math.min(currentMaxDim, 640), quality: 0.44, type: 'image/jpeg' },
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
            URL.revokeObjectURL(objectUrl);
            reject(new Error('Impossible d’initialiser la compression canvas.'));
            return;
          }
          ctx.drawImage(img, 0, 0, targetW, targetH);
          const candidate = canvas.toDataURL(step.type, step.quality);
          lastResult = candidate;
          if (candidate.length <= maxDataUrlBytes) {
            URL.revokeObjectURL(objectUrl);
            resolve({ dataUrl: candidate, byteSize: candidate.length });
            return;
          }
        }

        URL.revokeObjectURL(objectUrl);
        if (lastResult && lastResult.length <= 240 * 1024) {
          resolve({ dataUrl: lastResult, byteSize: lastResult.length });
          return;
        }
        reject(
          new Error(
            `Image trop complexe après compression (${Math.round(lastResult.length / 1024)} Ko). Utilisez une image plus légère ou créez le bucket Supabase "icdd-storage".`
          )
        );
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        reject(err instanceof Error ? err : new Error('Erreur lors de la compression image.'));
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Impossible de lire cette image. Vérifiez le format (JPG, PNG, WEBP).'));
    };

    img.src = objectUrl;
  });
}

/**
 * Upload a file directly to Supabase Storage.
 * Attempts to upload to the standard public buckets ('icdd-storage', 'shop', 'images', etc.).
 * If no public bucket exists yet, images are automatically resized/compressed to a compact
 * Firestore-safe Data URL unless `options.disallowBase64Fallback` is true.
 * NOTE (Musala): Never use the Base64 fallback or public buckets for confidential private Musala files.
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

  // List of potential buckets to try (never includes musala-private)
  const candidateBuckets =
    allowedBuckets && allowedBuckets.length > 0
      ? allowedBuckets
      : [preferredBucket, ...KNOWN_PUBLIC_BUCKETS];
  const uniqueBuckets = Array.from(new Set(candidateBuckets)).filter((b) => b !== 'musala-private');

  let lastUploadError = '';
  for (const bucketName of uniqueBuckets) {
    try {
      const { data, error } = await supabase.storage
        .from(bucketName)
        .upload(fileName, file, {
          cacheControl: '3600',
          upsert: true,
          contentType: file.type || 'image/jpeg',
        });

      if (!error && data?.path) {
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
      }
    } catch (err) {
      lastUploadError = err instanceof Error ? err.message : 'Erreur réseau Supabase';
    }
  }

  if (options?.disallowBase64Fallback) {
    throw new Error(
      `Aucun bucket Supabase public disponible (${lastUploadError || 'Bucket not found'}).`
    );
  }

  const isImage = file.type.startsWith('image/') || /\.(jpe?g|png|webp|gif)$/i.test(file.name);
  if (isImage) {
    const compressed = await compressImageToDataUrl(
      file,
      options?.maxFallbackDim ?? 1280,
      options?.maxFallbackBytes ?? 180 * 1024
    );
    return {
      url: compressed.dataUrl,
      source: 'fallback',
      byteSize: compressed.byteSize,
      fallbackReason: lastUploadError || 'Bucket Supabase non trouvé',
    };
  }

  if (file.size > MAX_RAW_FALLBACK_BYTES) {
    throw new Error(
      `Aucun bucket Supabase actif (${lastUploadError || 'Bucket not found'}) et fichier non-image trop volumineux (${Math.round(file.size / 1024)} Ko > 180 Ko).`
    );
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = reader.result as string;
      resolve({
        url: result,
        source: 'fallback',
        byteSize: result.length,
        fallbackReason: lastUploadError || 'Bucket Supabase non trouvé',
      });
    };
    reader.onerror = () => reject(new Error('Impossible de lire le fichier localement.'));
    reader.readAsDataURL(file);
  });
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
        hasUploadableBucket: false,
        buckets: [],
        message: 'API Supabase joignable, mais la liste des buckets est restreinte.',
      };
    }
    const bucketNames = data ? data.map((b) => b.name) : [];
    const hasUploadableBucket = bucketNames.some((b) => KNOWN_PUBLIC_BUCKETS.includes(b));
    return {
      connected: true,
      hasUploadableBucket,
      buckets: bucketNames,
      message: hasUploadableBucket
        ? `${bucketNames.length} bucket(s) Supabase actif(s) (${bucketNames.join(', ')}).`
        : 'Aucun bucket public Supabase détecté : les images importées sont automatiquement compressées pour Firestore.',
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
