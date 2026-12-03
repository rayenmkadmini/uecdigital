# UEC — Digital Manager

Plateforme de gestion de l'équipe Digital de l'UEC : tâches et Kanban, validations à deux niveaux,
réunions et procès-verbaux, espaces départements, évaluation de la performance pondérée par la
complexité, gestion documentaire, notifications temps réel, rapports PDF/ZIP et intégration Google Drive.

**Stack** : Next.js 15 (App Router, Server Actions) · React 19 · TypeScript strict · Tailwind CSS ·
Supabase (PostgreSQL, Auth, Storage, Realtime, RLS) · recharts · dnd-kit · pdf-lib · fflate.

---

## 1. Fonctionnalités

| Module | Contenu |
| --- | --- |
| **Tableau de bord** | KPI (tâches actives / terminées / en retard / en validation, réunions, performance), progression par département, tâches à risque, charge de travail, insights automatiques, activité récente. Vue adaptée au rôle. |
| **Tâches** | Titre, description, département, projet, responsable + collaborateurs, dates (création, début, deadline), priorité (Faible / Normal / Urgent / Critique), complexité 1-5, charge estimée, compétences, avancement, pièces jointes, commentaires avec @mentions, historique complet. |
| **Kanban** | Glisser-déposer entre À faire / En cours / En validation / Terminé / Refusé, avec les mêmes règles que le workflow (le serveur refuse les transitions interdites). Vue liste, filtres, recherche. |
| **Validation** | Le collaborateur soumet un livrable → le chef de département transmet, demande une révision ou refuse → la direction (Manager général / Super Admin) approuve définitivement. File « Validations » dédiée. |
| **Réunions** | Calendrier mensuel + liste, date/heure/durée, département, participants (RSVP, présence), ordre du jour, objectifs, compte rendu, décisions avec responsable et échéance, génération de tâches depuis les décisions, détection de conflits d'agenda, export du PV en PDF. |
| **Départements** | Rédaction, Design, Media, Administration : espace dédié (membres, tâches, réunions, documents, performance, rapport). |
| **Performance** | Score /100 : production pondérée par la complexité 35 %, respect des délais 25 %, qualité (validation au 1er passage) 20 %, taux de réalisation 10 %, participation 10 %. Tendances hebdomadaires, classement, comparaison des départements, évaluations hebdomadaires / mensuelles (60 % objectif + 40 % appréciation du responsable). |
| **Documents** | Upload (PDF, DOCX, XLSX, PPTX, ZIP, images, vidéos — 50 Mo), dossiers, classement par département / projet / tâche, aperçu, téléchargement, versions, partage par personne ou département (lecture / édition), liens sécurisés (expiration, nombre de téléchargements, révocation), import Google Drive. |
| **Rapports** | `/api/reports` : PDF (équipe, département, bilan individuel, PV de réunion) et ZIP (PDF + CSV tâches / performance / évaluations / journal). |
| **Intelligence** | Smart Deadline (alertes J-2, J-1, retards — scan planifié), Smart Assignment (suggestion des collaborateurs selon compétences, charge et disponibilité), Meeting Assistant (conflits, décisions → tâches, suivi des décisions), Performance Insights (points forts, difficultés, recommandations), journal d'activité. |
| **Communication** | Notifications temps réel (nouvelle tâche, modification, deadline proche, retard, validation / refus, commentaire, mention, invitation, décision, évaluation, annonce, partage de document), annonces internes, @mentions. |
| **Interface** | Responsive, mode sombre / clair, recherche globale (Ctrl/⌘ K) sur tâches, réunions, personnes, documents et projets. |

### Application installable (PWA)

Bouton **« Installer l'application »** (en-tête, menu latéral, page de connexion) : Chrome / Edge / Android
proposent l'installation native ; sur iPhone, un guide explique « Partager → Sur l'écran d'accueil ».
L'app s'ouvre ensuite dans sa propre fenêtre plein écran, avec l'icône UEC. Fichiers : `app/manifest.ts`,
`public/sw.js` (cache des ressources statiques + page hors ligne `public/offline.html`), `components/pwa/*`.
Après un changement des fichiers de `public/brand/`, incrémenter `VERSION` dans `public/sw.js`.

### Rôles

| Rôle | Code | Périmètre |
| --- | --- | --- |
| Super Admin | `SUPER_ADMIN` | Tout, y compris la gestion des comptes et des rôles. |
| Manager général | `MANAGER` | Supervision globale, approbation finale, évaluations, rapports. Ne peut pas créer de Super Admin. |
| Chef de département | `COORDINATOR` + `departments.coordinator_id` | Son département : tâches, première validation, réunions, évaluations, rapports. |
| Collaborateur | `MEMBER` | Ses tâches, ses réunions, les documents partagés, ses statistiques. |
| Staff | `STAFF` | Reçoit ses tâches directement de l'administration (sans département obligatoire), met à jour leur avancement (paliers 0-25-50-75-100 % + note) et suit son évaluation dans « Mon évaluation ». |

Toutes les règles d'accès sont appliquées **dans la base** (Row Level Security + triggers) ; l'interface
ne fait que refléter ces droits.

---

## 2. Installation

```bash
npm install
cp .env.example .env.local   # puis renseigner les valeurs
npm run dev
```

Variables : voir [`.env.example`](.env.example). Seules `NEXT_PUBLIC_SUPABASE_URL`,
`NEXT_PUBLIC_SUPABASE_ANON_KEY` (ou `_PUBLISHABLE_KEY`) et `NEXT_PUBLIC_SITE_URL` sont obligatoires.

### Base de données

Les migrations se trouvent dans `supabase/migrations/`. La migration de la plateforme
(`20261202090000_digital_manager_platform.sql`) est **idempotente** et s'applique après les migrations existantes,
suivie de `20261203110000_staff_role.sql` (rôle Staff).

```bash
# Projet Supabase de staging / nouveau projet
supabase link --project-ref <ref>
supabase db push                       # applique les migrations
psql "$DATABASE_URL" -f supabase/seed.sql   # données de démonstration (optionnel)
```

> ⚠️ Le seed refuse de s'exécuter si la base contient des comptes réels (hors `@demo.uec.tn`).
> Ne l'appliquez jamais sur la production.

Après la migration, dans le dashboard Supabase :

1. **Extensions** : activer `pg_cron` (le scan des échéances est alors planifié automatiquement chaque heure).
   Sans pg_cron, utilisez le cron Vercel (`vercel.json` → `/api/cron/deadlines`, nécessite `CRON_SECRET`
   et `SUPABASE_SERVICE_ROLE_KEY`). Le scan est aussi déclenché à l'ouverture de l'application (limité à un passage par heure).
2. **Realtime** : la table `notifications` est ajoutée à la publication `supabase_realtime` par la migration.
3. **Storage** : les buckets `documents` (privé) et `avatars` (public) et leurs politiques sont créés par la migration.

### Comptes de démonstration (seed)

Mot de passe commun : `Demo@2026!`

| Compte | Rôle |
| --- | --- |
| `superadmin@demo.uec.tn` | Super Admin |
| `manager@demo.uec.tn` | Manager général |
| `redaction.chef@demo.uec.tn` | Chef — Rédaction |
| `design.chef@demo.uec.tn` | Chef — Design |
| `media.chef@demo.uec.tn` | Chef — Media |
| `admin.chef@demo.uec.tn` | Chef — Administration |
| `staff@demo.uec.tn` | Staff (tâches confiées par l'administration) |
| `yassine.hamdi@`, `salma.bouzid@`, `omar.chaabane@`, `hamza.khelifi@`, `nour.saidi@`, `aziz.feki@`, `lina.mejri@`, `fares.ayari@`, `rim.belhadj@demo.uec.tn` | Collaborateurs |

Le seed crée 45 tâches réparties sur tous les statuts (terminées à temps / en retard, en révision,
refusées, à risque, en retard…), 26 réunions avec comptes rendus et décisions, des évaluations, des
annonces, des dossiers et un historique d'activité sur plusieurs semaines.

### Google Drive

1. Google Cloud Console → API & Services → activer **Google Drive API**.
2. Créer un client OAuth « Application Web », URI de redirection : `https://<votre-domaine>/api/google/callback`.
3. Renseigner `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_TOKEN_ENCRYPTION_KEY` (`openssl rand -base64 32`).
4. Paramètres → Intégrations → « Connecter Google Drive ». Les fichiers importés sont copiés dans le stockage UEC.

---

## 3. Tests et qualité

```bash
npm run typecheck   # TypeScript strict
npm run lint        # ESLint
npm run build       # build de production

# Base locale PostgreSQL 16 (stub Supabase : rôles, auth.uid(), storage)
npm run db:reset    # crée uec_dev : stub + migrations + seed
npm run db:test     # reconstruit uec_test et exécute scripts/db/test-digital-manager.sql
npm run db:types    # régénère types/database.ts depuis uec_dev
```

La suite SQL vérifie, en se connectant avec chaque rôle (`SET ROLE authenticated` + JWT simulé) :
isolation des départements, workflow de validation à deux niveaux, immutabilité des champs sensibles,
anti-escalade de rôles, notifications et journal générés par triggers, calcul des points et des scores,
suggestions d'assignation, conflits de réunions, documents / partages / liens sécurisés.

---

## 4. Architecture

```
app/
  actions/          Server Actions (zod + Supabase côté serveur, RLS appliquée)
  api/reports       Exports PDF / ZIP
  api/google/*      OAuth Google Drive
  api/cron/*        Scan planifié des échéances
  dashboard/*       Pages de l'application (tableau de bord, tâches, réunions, …)
  s/[token]         Page publique d'un lien de partage sécurisé
components/         UI (shell, tâches, réunions, performance, documents, graphiques…)
lib/
  auth/rbac.ts      Contexte utilisateur, rôles, gardes serveur
  data/*            Requêtes de lecture (server-only)
  reports/*         Moteur PDF / CSV / ZIP
  labels.ts         Libellés FR, métadonnées de statut / priorité, calcul des points
  insights.ts       Insights de performance
supabase/
  migrations/       Schéma, RLS, triggers, RPC
  seed.sql          Données de démonstration
scripts/db/         Base locale, tests SQL, génération des types
```

Points clés :

- **Points d'une tâche** = complexité × facteur priorité (0,8 / 1 / 1,25 / 1,5) × facteur charge (√(heures/4), borné 0,5–3).
- Les notifications et le journal d'activité sont produits par des **triggers** : impossible de les contourner depuis le client.
- Les fichiers sont stockés dans un bucket privé ; l'accès passe par des URL signées de courte durée générées après vérification des droits.
