# Security Summary

Ce document synthétise la finalisation technique, sécurité et fonctionnelle exécutée localement sur **ICDD.company + Musala** (sans aucun déploiement ni modification de la base de production).

## Travaux réalisés dans cette mission

1. **Vérification réelle des règles Firestore (`tests/firestore.rules.test.ts`)** :
   - Installation locale d’`openjdk-21-jre-headless` (21.0.13.1) et exécution complète de la suite sur l’émulateur Firestore (`npx firebase emulators:exec --only firestore --project icdd-musala-rules-test "npx vitest run tests/firestore.rules.test.ts"`).
   - **40/40 cas de test exécutés et validés** *(note : la numérotation du fichier atteint `40.`, avec 40 blocs `it(...)` au total)* couvrant OWNER, DG, Admin technique, CM, PM, Team Lead, Worker, Client, gouvernance M9-D2, provisionnement PM des travailleurs, transactions atomiques et protections anti-élévation de privilèges, sans aucun affaiblissement de `firestore.rules`.

2. **Finalisation des Cloud Functions (`functions/src/index.ts`, `functions/src/security.ts`)** :
   - Garde d’initialisation Admin SDK (`!admin.apps.length`), durcissement de `submitClientReview` (`isValidDocId(missionId)` / `isValidDocId(workerId)`, lecture transactionnelle de `musala_client_views` avant `tx.update` pour éviter tout échec si la vue n’existe pas).
   - Extension de `ALLOWED_BUCKETS` (`shop`, `images`, `public`, `media`, `icdd-public`, `musala-private`, etc.), séparation stricte de `AVATAR_ALLOWED_BUCKETS` (excluant `musala-private`) dans `validateOwnAvatarDeleteParams`.
   - Ajout de `createSignedUploadUrl` et `createSignedReadUrl` pour le bucket privé `musala-private` (validation MIME/extension, anti-path-traversal, vérification stricte des rôles et journalisation `media.signed_upload_issued`).
   - Installation des dépendances (`functions/node_modules`) et validation de `npm --prefix functions run lint` + `npm --prefix functions run build`.

3. **Connexion des Réalisations publiques & synchronisation des favoris** :
   - Connexion effective de `RealisationsView.tsx` aux données Firestore live (`icdd_realisations`) via `buildRealisationPhotosFromProjects` (`src/data/projects.ts`) : exclusion stricte des réalisations non publiées ou archivées, affichage `coverImage` + `galleryImages` dédupliqués, conservation des métadonnées éditoriales pour les visuels statiques, et fallback contrôlé vers `ICDD_PROJECTS` dans `App.tsx` uniquement lorsque la collection n’est pas encore migrée (`realisationsFallback && liveProjects.length === 0`).
   - Synchronisation unifiée des favoris (`mergeFavoriteProjects`) dans `UniversalProfileView.tsx` et `AuthModal.tsx`, et suppression du code mort favoris dans `LoginView.tsx`.

4. **Finalisation du stockage Supabase (`src/lib/supabase.ts`, `clientPortalService.ts`, `AdminDocumentsTab.tsx`, `useAdminGovernance.ts`)** :
   - Externalisation de `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY` (avec repli public maîtrisé pour prévisualisation).
   - Support d’upload/lecture signée sur `musala-private` (`uploadSignedFileToSupabase`, `requestSignedPrivateUploadUrl`, `requestSignedMediaReadUrl`, `storageBucket` / `storagePath` sur `MusalaProjectMedia`) lorsque `VITE_CLIENT_PORTAL_API_URL` est configuré, et **fail-closed strict** (`PRIVATE_STORAGE_BACKEND_REQUIRED`) en l’absence de backend (aucun repli DataURL ou URL publique pour `visibility === 'private'`).
   - Prise en charge de la suppression physique pour les fichiers publics ET privés (`deleteSupabaseMedia` via `bucket` + `objectPath`), avec mode transitoire documenté côté client tant que `VITE_CLIENT_PORTAL_API_URL` n’est pas déployé.

5. **Nettoyages ciblés & documentation** :
   - Activation réelle de `rememberMe` (`browserLocalPersistence` vs `browserSessionPersistence`) dans `firebase.ts`, `AuthContext.tsx` et `LoginView.tsx`.
   - Alignement de la valeur initiale `subject` dans `ContactView.tsx` (`"Aménagement d'appartement complet"`).
   - Suppression des composants orphelins `PortfolioView.tsx` et `AgencyView.tsx` (0 référence dans le dépôt).
   - Mise à jour de `.env.example`, `docs/BACKEND_SETUP.md` et `docs/SUPABASE_STORAGE_MIGRATION.md`.

## Risques restants & actions en attente de déploiement
- **Déploiement non effectué (conforme à la consigne)** : `firestore.rules`, `functions/` et l’hébergement frontend restent à déployer ; `VITE_CLIENT_PORTAL_API_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `CLIENT_PORTAL_PEPPER` et `ALLOWED_ORIGINS` restent à configurer en production.
- **Tant que les Cloud Functions ne sont pas déployées (`VITE_CLIENT_PORTAL_API_URL` absent)** :
  - Les documents `private` restent volontairement bloqués à l’envoi (fail-closed) ;
  - Le Portail Client et la suppression physique Supabase fonctionnent en mode transitoire ;
  - Les uploads terrain (`orders/` dans `AdminOrdersTab`, `team-lead-reports/`, `worker-reports/`) continuent d’utiliser des buckets publics par design transitoire jusqu’à bascule vers `musala-private`.
- **Repli DataURL Base64 (`≤ 300 Ko`)** conservé uniquement sur les uploads publics non privés en cas d’indisponibilité réseau Supabase.

---

## PoC Verification

Toutes les vérifications ci-dessous ont été exécutées localement **après les dernières modifications** sans toucher à la production :

- **Règles Firestore (Émulateur Firebase + Vitest)** :
  - `npx firebase emulators:exec --only firestore --project icdd-musala-rules-test "npx vitest run tests/firestore.rules.test.ts"` → **40/40 PASS** (`0 failed`).
- **Cloud Functions (`functions/`)** :
  - `npm --prefix functions run lint` (`tsc --noEmit`) → **SUCCÈS** (code 0).
  - `npm --prefix functions run build` (`tsc`) → **SUCCÈS** (code 0).
- **Suites de tests TypeScript (`npx tsx`)** :
  - `tests/musala.unit.test.ts` → **14/14 PASS**
  - `tests/profile.unit.test.ts` → **25/25 PASS**
  - `tests/mission5.preprod.test.ts` → **11/11 PASS**
  - `tests/mission8.core.test.ts` → **8/8 PASS**
  - `tests/mission9.core.test.ts` → **5/5 PASS**
  - `tests/functions.security.test.ts` → **15/15 PASS** *(inclut les nouveaux tests 12–15 sur `isValidDocId`, `validateOwnAvatarDeleteParams`, `validateSignedUploadParams` et `validateSignedReadParams`)*
- **Suite Réalisations, Favoris & Stockage (Vitest)** :
  - `npx vitest run tests/realisations.storage.test.ts` → **6/6 PASS** (`RS-01` à `RS-06`).
- **Total automatisé vérifié** : **124/124 PASS** (`0 failed`).
- **Build & Lint Frontend** : vérifiés via `compile_applet` et `lint_applet`.
