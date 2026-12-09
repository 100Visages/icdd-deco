# Plan de migration Supabase Storage (zéro coupure)

> **Statut** : Audit documenté — **aucun bucket n’a été modifié en production**.
> **Instance Supabase** : `https://pjlwrlgldidpjpoffbuk.supabase.co` (le frontend ne contient que la clé publique `sb_publishable_*`).

## 1. Classification des médias existants

| Catégorie | Dossiers actuels | Niveau de sensibilité | Bucket cible recommandé |
|---|---|---|---|
| Catalogue boutique (`shop_products`) | `products/`, `shop/` | **Public** | `icdd-public` (public) |
| Réalisations vitrine (`icdd_realisations`) | `realisations/` | **Public** | `icdd-public` (public) |
| Équipe publique (`staff_members`) | `avatars/`, `staff/` | **Public** | `icdd-public` (public) |
| Pièces jointes commandes (`direct_orders`) | `orders/` | **Sensible (client)** | `musala-private` (privé) |
| Rapports terrain (`musala_progress_reports`) | `worker-reports/`, `team-lead-reports/` | **Sensible (interne)** | `musala-private` (privé) |
| Médias chantier (`musala_project_media`) | `media/` (`internal` / `worker_authorized`) | **Sensible (interne)** | `musala-private` (privé) |
| Photos approuvées portail client | `musala_client_views.approvedMediaUrls` | **Restreint au jeton client** | `musala-private` (URL signée courte) |

## 2. État actuel upload / lecture / suppression

- **Upload (`src/lib/supabase.ts`)** : `uploadFileToSupabase()` tente l’upload via clé publique `publishable` sur `icdd-storage` (puis buckets candidats) et retourne `{ url, source, bucket, objectPath }`. Le repli Base64 est plafonné à **300 Ko** pour éviter de dépasser la limite Firestore de 1 Mo/document.
- **Lecture** : les URLs retournées sont actuellement des URLs publiques `/storage/v1/object/public/<bucket>/<path>`.
- **Suppression (`useMusalaMedia.deleteMediaRecord`)** :
  - Si `VITE_CLIENT_PORTAL_API_URL` est configuré **et** que l’URL est une URL Supabase publique valide, le client appelle `POST /deleteSupabaseMedia` avec le JWT Firebase (`Bearer <idToken>`). La Cloud Function vérifie l’identité admin, supprime physiquement l’objet via `SUPABASE_SERVICE_ROLE_KEY`, efface le document Firestore et journalise `media.delete_physical`.
  - Sans backend déployé (mode transitoire), seule la métadonnée Firestore est supprimée (le fichier physique reste orphelin dans Supabase Storage jusqu’au nettoyage).

## 3. Plan de migration sans casser les URLs existantes

1. **Phase A — Création des nouveaux buckets (aucun impact)** :
   - Conserver `icdd-storage` en lecture publique pendant la transition afin de ne casser aucune URL existante en base.
   - Créer `musala-private` (`public = false`) avec politique RLS bloquant tout accès anonyme (`anon`).
2. **Phase B — Déploiement des endpoints signés (Cloud Functions)** :
   - Déployer `deleteSupabaseMedia` (déjà prêt dans `functions/src/index.ts`).
   - Ajouter deux endpoints authentifiés côté Cloud Functions : `createSignedUploadUrl` (vérifie le JWT Firebase + rôle actif) et `createSignedReadUrl` (vérifie le rôle ou le jeton client HMAC valide, TTL 15 min).
3. **Phase C — Double écriture / bascule des nouveaux uploads** :
   - Router `orders/`, `worker-reports/`, `team-lead-reports/` et `musala_project_media` (`internal`) vers `musala-private`.
   - Enregistrer `{ storageBucket, storagePath }` en plus de `url` sur chaque document Firestore.
4. **Phase D — Rétro-migration des fichiers existants** :
   - Exécuter un script ponctuel côté serveur copiant les objets sensibles de `icdd-storage` vers `musala-private`, puis mettant à jour les documents Firestore avec `{ storageBucket, storagePath }`.
5. **Phase E — Verrouillage final** :
   - Une fois 100 % des documents sensibles migrés et vérifiés, supprimer les copies publiques sensibles d’`icdd-storage` et restreindre les politiques RLS d’écriture anonyme.

## 4. Politiques RLS Supabase recommandées (à appliquer manuellement en Phase E)

```sql
-- Interdire tout listage / lecture anonyme sur le bucket privé
create policy "Deny anon access on musala-private"
on storage.objects for all
to anon
using (bucket_id <> 'musala-private')
with check (bucket_id <> 'musala-private');

-- Lecture publique uniquement sur les buckets vitrine
create policy "Public read on icdd-public"
on storage.objects for select
to anon, authenticated
using (bucket_id = 'icdd-public');
```

> Les écritures et suppressions sur `musala-private` doivent passer exclusivement par les Cloud Functions munies de `SUPABASE_SERVICE_ROLE_KEY` (jamais exposée au navigateur).
