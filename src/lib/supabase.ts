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

/**
 * Upload a file directly to Supabase Storage.
 * Attempts to upload to the standard buckets (e.g. 'icdd-storage', 'shop', 'images', 'public').
 * If a bucket does not yet exist or has restrictive RLS, it provides a safe fallback base64
 * unless `options.disallowBase64Fallback` is true.
 * NOTE (Musala): Never use the Base64 fallback or public buckets for confidential private Musala files.
 */
export async function uploadFileToSupabase(
  file: File,
  preferredBucket: string = 'icdd-storage',
  folder: string = 'media',
  allowedBuckets?: string[],
  options?: { disallowBase64Fallback?: boolean }
): Promise<{ url: string; source: 'supabase' | 'fallback'; bucket?: string; objectPath?: string }> {
  const MAX_FALLBACK_BYTES = 300 * 1024;
  const fileExt = file.name.split('.').pop()?.toLowerCase() || 'jpg';
  const cleanName = file.name.replace(/[^a-zA-Z0-9]/g, '_').substring(0, 30);
  const fileName = `${folder}/${Date.now()}_${cleanName}.${fileExt}`;

  // List of potential buckets to try (never includes musala-private)
  const candidateBuckets = allowedBuckets && allowedBuckets.length > 0
    ? allowedBuckets
    : [
        preferredBucket,
        'icdd-storage',
        'icdd-public',
        'images',
        'shop',
        'avatars',
        'public',
        'media'
      ];
  const uniqueBuckets = Array.from(new Set(candidateBuckets)).filter((b) => b !== 'musala-private');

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
          };
        }
      }
    } catch {
      // Continue to next bucket
    }
  }

  if (options?.disallowBase64Fallback) {
    throw new Error(
      'Aucun bucket Supabase public disponible pour enregistrer ce fichier sans repli local.'
    );
  }

  if (file.size > MAX_FALLBACK_BYTES) {
    throw new Error(
      `Échec du téléversement Supabase et fichier trop volumineux (${Math.round(file.size / 1024)} Ko > 300 Ko) pour le repli aperçu local.`
    );
  }

  // Graceful fallback to client-side data URL so small local previews remain unblocked
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      resolve({ url: reader.result as string, source: 'fallback' });
    };
    reader.onerror = () => reject(new Error('Impossible de lire le fichier localement.'));
    reader.readAsDataURL(file);
  });
}

export async function checkSupabaseStorageConnection(): Promise<{ connected: boolean; buckets: string[]; message: string }> {
  try {
    const { data, error } = await supabase.storage.listBuckets();
    if (error) {
      return { connected: true, buckets: [], message: 'Connexion active (API Supabase opérationnelle)' };
    }
    const bucketNames = data ? data.map(b => b.name) : [];
    return { connected: true, buckets: bucketNames, message: bucketNames.length > 0 ? `${bucketNames.length} bucket(s) disponible(s)` : 'Connexion Supabase active (en attente de bucket public)' };
  } catch (err: any) {
    return { connected: false, buckets: [], message: err?.message || 'Erreur de connexion' };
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
