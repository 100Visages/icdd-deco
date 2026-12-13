/**
 * Homepage Config & Split-2 Domain Showcase Unit Tests
 *
 * Run with:
 *   npx vitest run tests/homepage.domain.test.ts
 */

import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import {
  DEFAULT_HOMEPAGE_CONFIG,
  mergeHomepageConfig,
} from '../src/utils/useAppData';
import {
  chunkPhotosIntoPairs,
  formatDomainPriceEstimate,
} from '../src/components/DomainShowcaseView';
import { buildRealisationPhotosFromProjects } from '../src/data/projects';
import type { Project } from '../src/types';

function makeDomainProject(overrides: Partial<Project> = {}): Project {
  return {
    id: 'dom_proj_1',
    title: 'Salon Prestige Stuc & Marbre',
    subtitle: 'Décoration Salons — Gombe',
    location: 'Gombe, Kinshasa',
    area: 65,
    year: 2026,
    mainCategory: 'Décoration',
    category: 'Décoration Gold',
    style: 'Gold Prestige',
    budgetRange: '≥ 700 $',
    startingPrice: 750,
    priceEstimateLabel: 'Estimation devis : Dès 750 $',
    description: 'Salon décoré.',
    fullDescription: 'Salon décoré complet.',
    coverImage: 'https://example.com/salon1.jpg',
    galleryImages: ['https://example.com/salon2.jpg'],
    services: ['Décoration'],
    specs: {
      duration: '2 semaines',
      wallSurface: '65 m²',
      finishType: 'Stuc vénitien',
      materials: ['Marbre', 'Staff'],
      lighting: 'LED indirect',
    },
    features: [],
    published: true,
    archived: false,
    ...overrides,
  };
}

describe('Homepage Config & Domain Showcase Helpers', () => {
  it('HD-01: mergeHomepageConfig conserve les valeurs par défaut et applique les overrides Admin', () => {
    const mergedDefault = mergeHomepageConfig(null);
    assert.equal(mergedDefault.mobileHeroMainImage, '/IMG_0385.png');
    assert.ok(mergedDefault.heroSlides.length >= 6);
    assert.equal(mergedDefault.universeOverrides?.Décoration?.startingLabel, 'Dès 350 $');

    const mergedCustom = mergeHomepageConfig({
      accueilBackgroundImage: 'https://example.com/custom-bg.jpg',
      universeOverrides: {
        Bureaux: {
          title: 'Bureaux Exécutifs Gombe',
          image: 'https://example.com/bureau-custom.jpg',
        },
      },
      shopPreviewImages: {
        portes: 'https://example.com/porte-custom.jpg',
      },
    });

    assert.equal(mergedCustom.accueilBackgroundImage, 'https://example.com/custom-bg.jpg');
    assert.equal(mergedCustom.universeOverrides?.Bureaux?.title, 'Bureaux Exécutifs Gombe');
    assert.equal(mergedCustom.universeOverrides?.Bureaux?.image, 'https://example.com/bureau-custom.jpg');
    // Unchanged domain retains defaults
    assert.equal(
      mergedCustom.universeOverrides?.Cuisines?.title,
      DEFAULT_HOMEPAGE_CONFIG.universeOverrides.Cuisines?.title
    );
    assert.equal(mergedCustom.shopPreviewImages.portes, 'https://example.com/porte-custom.jpg');
    assert.equal(
      mergedCustom.shopPreviewImages.staff,
      DEFAULT_HOMEPAGE_CONFIG.shopPreviewImages.staff
    );
  });

  it('HD-02: chunkPhotosIntoPairs divise les images en écrans de 2 blocs (pair et impair)', () => {
    assert.deepEqual(chunkPhotosIntoPairs(['a', 'b', 'c', 'd']), [
      ['a', 'b'],
      ['c', 'd'],
    ]);
    assert.deepEqual(chunkPhotosIntoPairs(['a', 'b', 'c']), [['a', 'b'], ['c']]);
    assert.deepEqual(chunkPhotosIntoPairs([]), []);
  });

  it('HD-03: formatDomainPriceEstimate priorise priceEstimateLabel puis startingPrice puis budgetRange', () => {
    const photos = buildRealisationPhotosFromProjects([
      makeDomainProject({ id: 'p1', priceEstimateLabel: 'Devis sur mesure : 850 $ - 1 200 $' }),
      makeDomainProject({
        id: 'p2',
        coverImage: 'https://example.com/p2.jpg',
        galleryImages: [],
        priceEstimateLabel: '',
        startingPrice: 480,
      }),
      makeDomainProject({
        id: 'p3',
        coverImage: 'https://example.com/p3.jpg',
        galleryImages: [],
        priceEstimateLabel: '',
        startingPrice: 0,
        budgetRange: '500 $ - 700 $',
      }),
    ]);

    assert.equal(formatDomainPriceEstimate(photos[0]), 'Devis sur mesure : 850 $ - 1 200 $');
    assert.equal(formatDomainPriceEstimate(photos[2]), 'Estimation devis : Dès 480 $');
    assert.equal(formatDomainPriceEstimate(photos[3]), 'Estimation devis : 500 $ - 700 $');
  });
});
