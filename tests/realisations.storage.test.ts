/**
 * Realisations, Favorites Sync & Client Portal Storage Unit Tests
 *
 * Run locally (uses Vite/Vitest so static image imports in projects.ts resolve):
 *   npx vitest run tests/realisations.storage.test.ts
 */

import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import {
  buildRealisationPhotosFromProjects,
  ICDD_PROJECTS,
  mergeFavoriteProjects,
} from '../src/data/projects.ts';
import {
  parseSupabasePublicUrl,
  requestPhysicalMediaDeletion,
  requestSignedMediaReadUrl,
  requestSignedPrivateUploadUrl,
} from '../src/utils/clientPortalService.ts';
import type { Project } from '../src/types.ts';

function makeProject(overrides: Partial<Project>): Project {
  return {
    id: 'real_live_1',
    title: 'Villa Gombe Prestige – Finition Deluxe',
    subtitle: 'Appartements — Gombe',
    location: 'Gombe, Kinshasa',
    area: 180,
    year: 2026,
    mainCategory: 'Appartements',
    category: 'Décoration luxueuse',
    style: 'Moderne',
    budgetRange: '800 $ - 1500 $',
    startingPrice: 800,
    description: 'Projet test live Firestore.',
    fullDescription: 'Description complète live Firestore.',
    coverImage: 'https://pjlwrlgldidpjpoffbuk.supabase.co/storage/v1/object/public/icdd-storage/realisations/cover.jpg',
    galleryImages: [
      'https://pjlwrlgldidpjpoffbuk.supabase.co/storage/v1/object/public/icdd-storage/realisations/cover.jpg',
      'https://pjlwrlgldidpjpoffbuk.supabase.co/storage/v1/object/public/icdd-storage/realisations/gal1.jpg',
    ],
    services: ['Staff', 'Peinture'],
    specs: {
      duration: '3 semaines',
      wallSurface: '180 m²',
      finishType: 'Stuc vénitien',
      materials: ['Staff'],
      lighting: 'LED',
    },
    features: ['LED indirect'],
    published: true,
    archived: false,
    ...overrides,
  };
}

describe('Realisations, Favorites Sync & Client Portal Storage', () => {
  it('RS-01: buildRealisationPhotosFromProjects inclut coverImage + galleryImages publiées et déduplique', () => {
    const live = [
      makeProject({ id: 'live_1' }),
      makeProject({
        id: 'live_2',
        title: 'Plafond Staff Salon',
        mainCategory: 'Staff',
        coverImage: 'https://pjlwrlgldidpjpoffbuk.supabase.co/storage/v1/object/public/icdd-storage/realisations/staff1.jpg',
        galleryImages: [],
      }),
    ];
    const photos = buildRealisationPhotosFromProjects(live);
    assert.equal(photos.length, 3);
    assert.equal(photos[0].projectId, 'live_1');
    assert.equal(photos[0].title, 'Villa Gombe Prestige');
    assert.equal(photos[1].image.endsWith('gal1.jpg'), true);
    assert.equal(photos[2].mainCategory, 'Staff');
  });

  it('RS-02: buildRealisationPhotosFromProjects exclut les réalisations non publiées ou archivées', () => {
    const mixed = [
      makeProject({ id: 'pub_1', published: true, archived: false }),
      makeProject({
        id: 'draft_1',
        published: false,
        archived: false,
        coverImage: 'https://example.com/draft.jpg',
        galleryImages: [],
      }),
      makeProject({
        id: 'arch_1',
        published: true,
        archived: true,
        coverImage: 'https://example.com/arch.jpg',
        galleryImages: [],
      }),
    ];
    const photos = buildRealisationPhotosFromProjects(mixed);
    assert.equal(photos.every((p) => p.projectId === 'pub_1'), true);
  });

  it('RS-03: Fallback statique ICDD_PROJECTS génère la galerie statique complète lorsque non migré', () => {
    const fallbackPhotos = buildRealisationPhotosFromProjects(ICDD_PROJECTS);
    assert.ok(fallbackPhotos.length >= ICDD_PROJECTS.length);
  });

  it('RS-04: mergeFavoriteProjects synchronise favoris Firestore + favoris statiques hérités', () => {
    const staticFirst = ICDD_PROJECTS[0];
    const liveCustom = makeProject({ id: 'live_fav_99', title: 'Cuisine Sur Mesure' });
    const liveOverride = makeProject({ id: staticFirst.id, title: 'Titre Mis à Jour Firestore' });
    const unpublishedLive = makeProject({ id: 'hidden_live', published: false });

    const merged = mergeFavoriteProjects(
      [staticFirst.id, 'live_fav_99', 'hidden_live', 'unknown_id'],
      [liveOverride, liveCustom, unpublishedLive]
    );
    assert.equal(merged.length, 2);
    assert.equal(merged[0].title, 'Titre Mis à Jour Firestore');
    assert.equal(merged[1].id, 'live_fav_99');
  });

  it('RS-05: Stockage privé fail-closed sans VITE_CLIENT_PORTAL_API_URL configuré', async () => {
    await assert.rejects(
      () =>
        requestSignedPrivateUploadUrl({
          projectId: 'proj_1',
          fileName: 'contrat.pdf',
          contentType: 'application/pdf',
          visibility: 'private',
          idToken: 'fake',
        }),
      /PRIVATE_STORAGE_BACKEND_REQUIRED/
    );
    await assert.rejects(
      () => requestSignedMediaReadUrl({ mediaId: 'med_1', idToken: 'fake' }),
      /PRIVATE_STORAGE_BACKEND_REQUIRED/
    );
  });

  it('RS-06: requestPhysicalMediaDeletion en mode transitoire sans backend retourne deletedPhysically=false sans crash', async () => {
    const res = await requestPhysicalMediaDeletion({
      mediaId: 'med_1',
      bucket: 'musala-private',
      objectPath: 'musala/proj_1/doc.pdf',
      idToken: 'fake',
    });
    assert.deepEqual(res, { deletedPhysically: false });
    assert.equal(parseSupabasePublicUrl('https://pjlwrlgldidpjpoffbuk.supabase.co/storage/v1/object/public/shop/a.jpg')?.bucket, 'shop');
  });
});
