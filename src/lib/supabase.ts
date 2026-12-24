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

// Unified public bucket on Supabase Storage (all public media assets)
const UNIFIED_PUBLIC_BUCKET = 'icdd-storage';

let activeBucketConfirmed = false;

export function resetSupabaseBucketCache(): void {
  activeBucketConfirmed = false;
}

/**
 * Upload a file directly to Supabase Storage (`icdd-storage`).
 * Strictly fail-closed: NEVER falls back to Base64 in Firestore.
 * Throws a clear French error if Supabase rejects the upload.
 */
export async function uploadFileToSupabase(
  file: File,
  _preferredBucket: string = UNIFIED_PUBLIC_BUCKET,
  folder: string = 'media',
  _allowedBuckets?: string[],
  _options?: {
    disallowBase64Fallback?: boolean;
    maxFallbackDim?: number;
    maxFallbackBytes?: number;
  }
): Promise<{
  url: string;
  source: 'supabase';
  bucket: string;
  objectPath: string;
  byteSize: number;
}> {
  const { uploadImage, MEDIA_PRESETS } = await import('../services/MediaService');
  const lowerFolder = (folder || '').toLowerCase();
  const preset = lowerFolder.includes('homepage')
    ? MEDIA_PRESETS.hero
    : lowerFolder.includes('slide')
    ? MEDIA_PRESETS.slide
    : lowerFolder.includes('avatar') || lowerFolder.includes('staff')
    ? MEDIA_PRESETS.avatar
    : lowerFolder.includes('report')
    ? MEDIA_PRESETS.report
    : lowerFolder.includes('order') || lowerFolder.includes('musala')
    ? MEDIA_PRESETS.document
    : MEDIA_PRESETS.catalog;

  const ref = await uploadImage({
    file,
    folder,
    preset,
    bucket: UNIFIED_PUBLIC_BUCKET,
  });

  activeBucketConfirmed = true;
  return {
    url: ref.url,
    source: 'supabase',
    bucket: ref.bucket,
    objectPath: ref.path,
    byteSize: ref.sizeBytes,
  };
}

export async function checkSupabaseStorageConnection(): Promise<{
  connected: boolean;
  hasUploadableBucket: boolean;
  buckets: string[];
  message: string;
}> {
  try {
    // Verify the unified public bucket `icdd-storage` directly (listBuckets returns [] under anon RLS)
    const { error } = await supabase.storage
      .from(UNIFIED_PUBLIC_BUCKET)
      .list('', { limit: 1 });
    if (error) {
      return {
        connected: true,
        hasUploadableBucket: false,
        buckets: [],
        message: `Bucket Supabase « ${UNIFIED_PUBLIC_BUCKET} » inaccessible (${error.message}). Vérifiez les politiques Storage.`,
      };
    }
    activeBucketConfirmed = true;
    return {
      connected: true,
      hasUploadableBucket: true,
      buckets: [UNIFIED_PUBLIC_BUCKET],
      message: `Connecté à Supabase Storage (${UNIFIED_PUBLIC_BUCKET}) — toutes les photos sont stockées hors Firestore.`,
    };
  } catch (err: unknown) {
    return {
      connected: false,
      hasUploadableBucket: activeBucketConfirmed,
      buckets: activeBucketConfirmed ? [UNIFIED_PUBLIC_BUCKET] : [],
      message: err instanceof Error ? err.message : 'Erreur de connexion Supabase',
    };
  }
}

/**
 * Dedicated profile photo uploader bound to a Firebase Auth UID (`avatars/{uid}/...`).
 * Stores compressed image strictly in Supabase Storage (`icdd-storage`), never in Firestore Base64.
 */
export async function uploadUserAvatar(
  file: File,
  uid: string
): Promise<{ url: string; source: 'supabase'; bucket: string; objectPath: string }> {
  if (!uid || !/^[a-zA-Z0-9_-]{1,128}$/.test(uid)) {
    throw new Error('Identifiant utilisateur invalide pour le téléversement.');
  }
  const { validateAvatarFile } = await import('../utils/profileAccess');
  const check = validateAvatarFile(file);
  if (!check.ok) {
    throw new Error(check.error);
  }

  const { uploadImage, MEDIA_PRESETS } = await import('../services/MediaService');
  const ref = await uploadImage({
    file,
    folder: `avatars/${uid}`,
    preset: MEDIA_PRESETS.avatar,
    bucket: UNIFIED_PUBLIC_BUCKET,
  });

  activeBucketConfirmed = true;
  return {
    url: ref.url,
    source: 'supabase',
    bucket: ref.bucket,
    objectPath: ref.path,
  };
}
