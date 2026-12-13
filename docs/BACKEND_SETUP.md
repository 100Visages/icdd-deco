# Guide de déploiement du backend de confiance (Firebase Cloud Functions)

> **Statut actuel** : Le code serveur dans `functions/` compile sans erreur TypeScript et reste **non déployé** à ce stade (`VITE_CLIENT_PORTAL_API_URL` vide en local).

## Pourquoi un backend est requis en production

1. **Portail client `/musala/client`** (`clientPortalLookup` + `submitClientReview`) :
   - Sans backend, le hachage SHA-256 s'effectue dans le navigateur (le hash agit donc comme jeton porteur) et le rate-limiting reste en mémoire React.
   - Une fois `clientPortalLookup` déployée, le jeton est vérifié côté serveur par **HMAC-SHA256 avec poivre secret (`CLIENT_PORTAL_PEPPER`)**, soumis à un **rate-limiting persistant Firestore** (`_server_rate_limits`), et la projection est filtrée par liste blanche.
   - `submitClientReview` vérifie l’éligibilité `AFTER_MISSION` (`validated` / `closed`), verrouille l’unicité et met à jour atomiquement `musala_client_views`.
   - Ensuite, retirez l'accès `allow get` public sur `musala_client_access` et `musala_client_views` dans `firestore.rules`.

2. **Médias privés & suppression physique Supabase** (`deleteSupabaseMedia`, `deleteOwnAvatar`, `createSignedUploadUrl`, `createSignedReadUrl`) :
   - Le frontend SPA ne contient que la clé publique `publishable` Supabase.
   - `deleteSupabaseMedia` vérifie le JWT Firebase (`verifyIdToken`) + le statut administrateur (`/admins/{uid}.active == true` ou UID propriétaire `YBucWrahPPeh39nqcEaBd1ipVic2`) avant de supprimer physiquement le fichier (bucket public ou `musala-private`) avec `SUPABASE_SERVICE_ROLE_KEY`.
   - `deleteOwnAvatar` autorise uniquement un compte actif à supprimer physiquement sa propre photo sous `avatars/{uid}/...` dans un bucket d'avatars autorisé (jamais `musala-private`).
   - `createSignedUploadUrl` délivre aux rôles autorisés (`OWNER`, `DG`, `admin`, `project_manager`, `customer_manager`) un jeton d'upload signé vers le bucket privé `musala-private`.
   - `createSignedReadUrl` vérifie le rôle et la visibilité du document `musala_project_media` avant de délivrer une URL signée courte (15 minutes).

## Variables d'environnement serveur (Firebase Secrets)

Définissez ces secrets côté Firebase (ne **jamais** les préfixer par `VITE_` ni les commiter) :

- `CLIENT_PORTAL_PEPPER` : chaîne aléatoire 32+ octets (`openssl rand -hex 32`)
- `SUPABASE_URL` : URL de l'instance Supabase
- `SUPABASE_SERVICE_ROLE_KEY` : clé `service_role` Supabase
- `ALLOWED_ORIGINS` : liste d'origines séparées par virgules (ex. `https://icdd.company,https://www.icdd.company`) — **fail-closed** en production si vide
- `FIRESTORE_DATABASE_ID` : `ai-studio-1c0cc689-9396-4fba-8f1b-137c2ffa04f7`

## Variables frontend (optionnelles pour surcharger ou activer le backend)

```env
VITE_SUPABASE_URL=https://pjlwrlgldidpjpoffbuk.supabase.co
VITE_SUPABASE_ANON_KEY=sb_publishable_...
VITE_CLIENT_PORTAL_API_URL=https://europe-west1-gen-lang-client-0912984880.cloudfunctions.net
```

## Étapes de déploiement manuel (hors AI Studio)

```bash
cd functions
npm install
npm run build
firebase deploy --only functions
```

