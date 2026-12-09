# Matrice des Permissions — ICDD.company & Musala

> **Statut** : Synchronisée avec le fichier local `firestore.rules` (non déployé en production à ce stade).
> **Propriétaire principal** : UID Firebase `YBucWrahPPeh39nqcEaBd1ipVic2` (`charlysalamau@gmail.com` — autorité vérifiée exclusivement par UID côté serveur).

## Rôles système

| Rôle | Identification serveur | Statut actif requis |
|---|---|---|
| **Propriétaire principal (`owner`)** | `isPrimaryOwnerUid(request.auth.uid)` | Toujours actif, non rétrogradable, non supprimable |
| **Admin secondaire (`admin`)** | `/admins/{uid}.active == true` | `active == true` |
| **Project Manager (`project_manager`)** | `/users/{uid}.role == 'project_manager'` | `status == 'active'` |
| **Responsable Client (`customer_manager`)** | `/users/{uid}.role == 'customer_manager'` | `status == 'active'` |
| **Chef d'équipe (`team_lead`)** | `/users/{uid}.role == 'team_lead'` | `status == 'active'` |
| **Travailleur (`worker`)** | `/users/{uid}.role == 'worker'` | `status == 'active'` |
| **Client portail (`/musala/client`)** | Jeton secret haché SHA-256 actif + non expiré (`expiresAtTs > request.time`) | Sans compte traditionnel |
| **Visiteur public** | Non authentifié (`request.auth == null`) | Lecture catalogues publics uniquement |

## Matrice par collection Firestore

| Collection | Public | Client portail | Worker | Team Lead | Customer Manager | Project Manager | Admin secondaire | Propriétaire |
|---|---|---|---|---|---|---|---|---|
| `shop_products` | R | R | R | R | R | R | R/W/D | R/W/D |
| `staff_members` | R | R | R | R | R | R | R/W/D | R/W/D |
| `icdd_services` | R | R | R | R | R | R | R/W/D | R/W/D |
| `icdd_realisations` | R | R | R | R | R | R | R/W/D | R/W/D |
| `quotes` | C (pending) | — | Own R | Own R | R/C/U | Own R | R/C/U/D | R/C/U/D |
| `messages` | C (unread) | — | — | — | R/U | — | R/U/D | R/U/D |
| `direct_orders` | C (pending) | — | Own R / `notes` | Own R / `notes` | R/C/U (anti-tamper) | Own R / `notes` | R/C/U/D | R/C/U/D |
| `app_settings/catalog_meta` | get | get | get | get | get | get | R/W | R/W |
| `app_settings/counters` | — | — | get | get | get/W | get | R/W | R/W |
| `app_settings/musala_config` | — | — | get | get | get | get | R uniquement | **R/W (Owner)** |
| `users` | — | — | Own R / profil perso (actif) | Own R / profil perso (actif) | Own R / profil perso (actif) | Own R / profil perso (actif) | R/C/U (non-admin) | R/C/U |
| `admins` | — | — | Own get | Own get | Own get | Own get | get | **list/C/U (Owner)** |
| `musala_user_permissions` | — | — | Own get | Own get | Own get | Own get | R uniquement | **R/C/U/D (Owner)** |
| `musala_workers` | — | — | Own R / **self-update borné** (`userId`) | R (+ own self-update) | R (+ own self-update) | R/C/U | R/C/U/D | R/C/U/D |
| `musala_position_requests` | — | — | Own R / C (`pending`) | Own R / C (`pending`) | Own R / C (`pending`) | Own R / C (`pending`) | R / U (`approved`/`rejected`) | R / U (`approved`/`rejected`) |
| `musala_teams` | — | — | **Own `memberIds`** R | **Own `leadUid`** R | R | R/C/U | R/C/U/D | R/C/U/D |
| `musala_orders` | — | — | — | — | R/C/U | R + **U conversion seul.** | R/C/U/D | R/C/U/D |
| `musala_projects` | — | — | Assigned R | Assigned R | R + `stages` publish | R/C/U | R/C/U/D | R/C/U/D |
| `musala_assignments` | — | — | Own R + statut exécution | **Own `teamLeadUid`** R + vérif. | R | R/C/U | R/C/U/D | R/C/U/D |
| `musala_tasks` | — | — | Own R + statut (no approve) | **Own `teamLeadUid`** R/C (no approve)/U | — | R/C/U (no self-approve) | R/C/U/D | R/C/U/D |
| `musala_progress_reports` | — | — | Own R/C/resubmit (**champs figés**) | **Own `teamLeadUid`** R + verify (Step 1) | — | R + validate (Step 2) | R/C/U/D | R/C/U/D |
| `musala_worker_reviews` | — | **C AFTER_MISSION strict** | Own (`workerId`) R | — | R | R/C (`internal`) | R/C/U (mod.)/D | R/C/U (mod.)/D |
| `musala_project_media` | — | — | `worker_authorized`/`client_approved` | `worker_authorized`/`client_approved` | R/C/U | R/C/U | R/C/U/D | R/C/U/D |
| `musala_client_access` | — | get by hash (active + unexpired) | — | — | R/C/U | R | R/C/U/D | R/C/U/D |
| `musala_client_views` | — | get by hash (active + unexpired) | — | — | R/C/U | R | R/C/U/D | R/C/U/D |
| `musala_notifications` | — | — | Own R/U(`read`)/D | Own + C | Own + C | Own + C | R/C/U/D | R/C/U/D |
| `musala_activity_logs` | — | — | C immutable (role vérifié) | C immutable (role vérifié) | C immutable (role vérifié) | C immutable (role vérifié) | R + C immutable | R + C immutable |

## Invariants de sécurité critiques

1. **Aucune auto-approbation** : un travailleur ne peut ni passer une tâche à `approved`, ni vérifier/valider son propre rapport.
2. **Séparation des paramètres & permissions** : seuls les appels du propriétaire principal (`YBucWrahPPeh39nqcEaBd1ipVic2`) peuvent écrire `admins`, `musala_user_permissions` et `app_settings/musala_config`.
3. **Protection financière `musala_orders`** : le `project_manager` ne peut modifier que les 8 champs de conversion projet (`status`, `convertedProjectId`, `convertedProjectCode`, `convertedByUid`, `convertedByName`, `convertedAt`, `conversionReason`, `updatedAt`).
4. **Isolation inter-équipes** : le `team_lead` est strictement borné à `teamLeadUid == request.auth.uid` sur `musala_assignments`, `musala_tasks` et `musala_progress_reports`.
5. **AFTER_MISSION serveur** : un avis client n'est accepté que si la mission existe, a le statut `validated` ou `closed`, correspond au `workerId` et appartient à la commande/projet du jeton actif et non expiré (`expiresAtTs > request.time`).
6. **Journaux d'audit immuables** : `update` et `delete` sont interdits (`if false`), `actorId` doit égaler `request.auth.uid`, et `actorRole` est validé côté serveur contre l'identité réelle de l'appelant.
7. **Profils & demandes de poste bornés** : un utilisateur actif ne peut modifier que ses champs personnels autorisés (jamais `role`, `status`, `workerId`, `uid`, `email`). Un travailleur lié ne peut modifier que ses champs professionnels autorisés (jamais `functionTitle` officiel, `status`, `teamId`, `verifiedSkills`, salaire). Le poste officiel ne change que via approbation explicite d'un administrateur autorisé sur `musala_position_requests`. La suppression physique d'avatar (`deleteOwnAvatar`) est strictement confinée à `avatars/{uid}/...`.
