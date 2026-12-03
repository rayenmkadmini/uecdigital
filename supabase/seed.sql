-- ============================================================================
-- UEC DIGITAL MANAGER — REALISTIC DEMO DATA (local / staging ONLY)
-- ----------------------------------------------------------------------------
-- Departments : Rédaction, Design, Media, Administration
-- 16 demo accounts — password for every account:  Demo@2026!
--
--   superadmin@demo.uec.tn        Super Admin
--   manager@demo.uec.tn           Manager général
--   redaction.chef@demo.uec.tn    Chef de département Rédaction
--   design.chef@demo.uec.tn       Chef de département Design
--   media.chef@demo.uec.tn        Chef de département Media
--   admin.chef@demo.uec.tn        Chef de département Administration
--   staff@demo.uec.tn             Staff (reçoit ses tâches de l'administration)
--   + 9 collaborateurs  (prenom.nom@demo.uec.tn)
--
-- All dates are relative to now() so the dashboards always look "live".
-- The script refuses to run on a database that already holds real accounts.
-- ============================================================================

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM auth.users WHERE email NOT LIKE '%@demo.uec.tn') THEN
    RAISE EXCEPTION 'SEED REFUSED: this database contains non-demo accounts. The demo seed is for local/staging databases only.';
  END IF;
END
$$;

SELECT setseed(0.2026);

-- Silence automatic journal/notification triggers while bulk-loading history;
-- a coherent, back-dated history is generated at the end of the script.
ALTER TABLE public.tasks DISABLE TRIGGER trg_journal_tasks;
ALTER TABLE public.tasks DISABLE TRIGGER trg_notify_task_change;
ALTER TABLE public.task_assignees DISABLE TRIGGER trg_notify_task_assignment;
ALTER TABLE public.task_comments DISABLE TRIGGER trg_notify_task_comment;
ALTER TABLE public.task_comments DISABLE TRIGGER trg_journal_comments;
ALTER TABLE public.meetings DISABLE TRIGGER trg_journal_meetings;
ALTER TABLE public.meeting_attendees DISABLE TRIGGER trg_notify_meeting_invite;
ALTER TABLE public.meeting_decisions DISABLE TRIGGER trg_notify_decision_owner;
ALTER TABLE public.meeting_decisions DISABLE TRIGGER trg_journal_decisions;
ALTER TABLE public.evaluations DISABLE TRIGGER trg_notify_evaluation;
ALTER TABLE public.evaluations DISABLE TRIGGER trg_journal_evaluations;
ALTER TABLE public.announcements DISABLE TRIGGER trg_notify_announcement;

-- ----------------------------------------------------------------------------
-- 1. DEPARTMENTS
-- ----------------------------------------------------------------------------
UPDATE public.departments SET is_active = false
WHERE code IN ('VIDEO', 'WEB', 'STRATEGY', 'SOCIAL_MEDIA', 'INNOVATION');

INSERT INTO public.departments (id, name, code, description, icon, color, is_active) VALUES
  ('d0000000-0000-4000-8000-000000000001', 'Rédaction', 'REDACTION',
   'Rédaction des publications, articles, communiqués et contenus éditoriaux.', 'pen-line', '#0EA5E9', true),
  ('d0000000-0000-4000-8000-000000000002', 'Design', 'DESIGN_STUDIO',
   'Création des affiches, visuels, identités graphiques et supports.', 'palette', '#EC4899', true),
  ('d0000000-0000-4000-8000-000000000003', 'Media', 'MEDIA',
   'Photographie, vidéo, montage, couverture des événements et publication.', 'camera', '#8B5CF6', true),
  ('d0000000-0000-4000-8000-000000000004', 'Administration', 'ADMIN',
   'Coordination, gestion des responsables et supervision générale.', 'briefcase', '#F59E0B', true)
ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description,
  icon = EXCLUDED.icon, color = EXCLUDED.color, is_active = true;

-- The legacy "Design & Branding" department keeps its data but is hidden in the demo
UPDATE public.departments SET is_active = false WHERE code = 'DESIGN';

-- ----------------------------------------------------------------------------
-- 2. ACCOUNTS (auth.users → profiles via trigger)
-- ----------------------------------------------------------------------------
DROP TABLE IF EXISTS demo_people;
CREATE TEMP TABLE demo_people (
  idx int PRIMARY KEY,
  id uuid,
  email text,
  full_name text,
  role text,
  dept_code text,
  job_title text,
  skills text[],
  capacity int
);

INSERT INTO demo_people VALUES
 (1,  'a0000000-0000-4000-8000-000000000001', 'superadmin@demo.uec.tn',     'Skander Ben Ammar',  'SUPER_ADMIN', 'ADMIN',     'Président — Super Admin',            '{gouvernance,stratégie}', 20),
 (2,  'a0000000-0000-4000-8000-000000000002', 'manager@demo.uec.tn',        'Meriem Jaziri',      'MANAGER',     'ADMIN',     'Manager général du Pôle Digital',    '{coordination,planning,stratégie}', 30),
 (3,  'a0000000-0000-4000-8000-000000000003', 'redaction.chef@demo.uec.tn', 'Amira Trabelsi',     'COORDINATOR', 'REDACTION', 'Rédactrice en chef',                 '{rédaction,journalisme,seo}', 30),
 (4,  'a0000000-0000-4000-8000-000000000004', 'yassine.hamdi@demo.uec.tn',  'Yassine Hamdi',      'MEMBER',      'REDACTION', 'Rédacteur web',                      '{rédaction,seo,communiqués}', 25),
 (5,  'a0000000-0000-4000-8000-000000000005', 'salma.bouzid@demo.uec.tn',   'Salma Bouzid',       'MEMBER',      'REDACTION', 'Content writer',                     '{storytelling,réseaux sociaux,traduction ar/fr}', 20),
 (6,  'a0000000-0000-4000-8000-000000000006', 'omar.chaabane@demo.uec.tn',  'Omar Chaabane',      'MEMBER',      'REDACTION', 'Rédacteur sportif',                  '{journalisme,interviews,rédaction}', 20),
 (7,  'a0000000-0000-4000-8000-000000000007', 'design.chef@demo.uec.tn',    'Ines Mansour',       'COORDINATOR', 'DESIGN_STUDIO', 'Directrice artistique',          '{branding,illustrator,affiches}', 30),
 (8,  'a0000000-0000-4000-8000-000000000008', 'hamza.khelifi@demo.uec.tn',  'Hamza Khelifi',      'MEMBER',      'DESIGN_STUDIO', 'Graphiste',                      '{affiches,photoshop,illustrator}', 20),
 (9,  'a0000000-0000-4000-8000-000000000009', 'nour.saidi@demo.uec.tn',     'Nour Saidi',         'MEMBER',      'DESIGN_STUDIO', 'UI/UX designer',                 '{figma,ui,branding}', 25),
 (10, 'a0000000-0000-4000-8000-000000000010', 'aziz.feki@demo.uec.tn',      'Aziz Feki',          'MEMBER',      'DESIGN_STUDIO', 'Motion designer',                '{motion,after effects,montage}', 20),
 (11, 'a0000000-0000-4000-8000-000000000011', 'media.chef@demo.uec.tn',     'Karim Dridi',        'COORDINATOR', 'MEDIA',     'Responsable Media',                  '{vidéo,photographie,direction}', 30),
 (12, 'a0000000-0000-4000-8000-000000000012', 'lina.mejri@demo.uec.tn',     'Lina Mejri',         'MEMBER',      'MEDIA',     'Photographe',                        '{photographie,lightroom,couverture événement}', 25),
 (13, 'a0000000-0000-4000-8000-000000000013', 'fares.ayari@demo.uec.tn',    'Farès Ayari',        'MEMBER',      'MEDIA',     'Vidéaste & monteur',                 '{vidéo,montage,premiere pro}', 25),
 (14, 'a0000000-0000-4000-8000-000000000014', 'rim.belhadj@demo.uec.tn',    'Rim Belhadj',        'MEMBER',      'MEDIA',     'Community manager',                  '{publication,réseaux sociaux,planning}', 20),
 (15, 'a0000000-0000-4000-8000-000000000015', 'admin.chef@demo.uec.tn',     'Mohamed Jlassi',     'COORDINATOR', 'ADMIN',     'Secrétaire général',                 '{coordination,planning,rédaction}', 30),
 (16, 'a0000000-0000-4000-8000-000000000016', 'staff@demo.uec.tn',          'Sami Gharbi',        'STAFF',       NULL,        'Staff — logistique & événements',    '{logistique,événementiel,accueil}', 25);

INSERT INTO auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
)
SELECT '00000000-0000-0000-0000-000000000000', p.id, 'authenticated', 'authenticated', p.email,
       crypt('Demo@2026!', gen_salt('bf')), now() - interval '90 days',
       '{"provider":"email","providers":["email"]}'::jsonb,
       jsonb_build_object('full_name', p.full_name),
       now() - interval '90 days', now(), '', '', '', ''
FROM demo_people p
ON CONFLICT (id) DO NOTHING;

INSERT INTO auth.identities (id, provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
SELECT gen_random_uuid(), p.id::text, p.id,
       jsonb_build_object('sub', p.id::text, 'email', p.email, 'email_verified', true),
       'email', now() - interval '1 day', now() - interval '90 days', now()
FROM demo_people p
ON CONFLICT (provider_id, provider) DO NOTHING;

-- Profiles are created by the on_auth_user_created trigger; enrich them
INSERT INTO public.profiles (id, email, full_name)
SELECT p.id, p.email, p.full_name FROM demo_people p
ON CONFLICT (id) DO NOTHING;

UPDATE public.profiles pr
SET role = p.role, full_name = p.full_name, job_title = p.job_title, skills = p.skills,
    weekly_capacity_hours = p.capacity, is_active = true,
    bio = 'Membre de l''équipe Digital — ' || p.job_title,
    phone = '+216 2' || lpad((p.idx * 731 % 10000000)::text, 7, '0')
FROM demo_people p WHERE pr.id = p.id;

INSERT INTO public.user_preferences (user_id, language, theme)
SELECT id, 'fr', 'dark' FROM demo_people
ON CONFLICT (user_id) DO NOTHING;

UPDATE public.departments d SET coordinator_id = p.id
FROM demo_people p
WHERE p.role = 'COORDINATOR' AND d.code = p.dept_code;

INSERT INTO public.department_members (department_id, user_id, joined_at)
SELECT d.id, p.id, now() - interval '120 days' + (p.idx || ' days')::interval
FROM demo_people p JOIN public.departments d ON d.code = p.dept_code
WHERE p.role IN ('MEMBER', 'COORDINATOR', 'MANAGER')
ON CONFLICT (department_id, user_id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 3. PROJECTS
-- ----------------------------------------------------------------------------
INSERT INTO public.projects (id, code, title, description, department_id, manager_id, status, priority, start_date, deadline, progress, created_by, created_at)
SELECT v.id::uuid, v.code, v.title, v.descr, d.id, d.coordinator_id, v.status, v.priority,
       (current_date + v.start_off), (current_date + v.end_off), v.progress, d.coordinator_id,
       now() + (v.start_off || ' days')::interval
FROM (VALUES
  ('b0000000-0000-4000-8000-000000000001', 'RED-MAG-12', 'Magazine digital #12',
   'Numéro spécial fin de saison : interviews, portraits, analyses et rétrospective.', 'REDACTION', 'ACTIVE', 'HIGH', -50, 20, 55),
  ('b0000000-0000-4000-8000-000000000002', 'DES-ID-2627', 'Identité visuelle saison 2026/27',
   'Refonte de la charte graphique, des templates réseaux sociaux et des supports print.', 'DESIGN_STUDIO', 'ACTIVE', 'CRITICAL', -60, 25, 62),
  ('b0000000-0000-4000-8000-000000000003', 'MED-TOURNOI', 'Couverture du tournoi inter-clubs',
   'Couverture photo/vidéo complète, publication en temps réel et best-of final.', 'MEDIA', 'ACTIVE', 'HIGH', -40, 15, 48),
  ('b0000000-0000-4000-8000-000000000004', 'ADM-AG-2026', 'Assemblée générale annuelle',
   'Préparation logistique, rapport moral et financier, convocations et PV.', 'ADMIN', 'PLANNING', 'MEDIUM', -20, 25, 20)
) AS v(id, code, title, descr, dept, status, priority, start_off, end_off, progress)
JOIN public.departments d ON d.code = v.dept
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.project_members (project_id, user_id, role_in_project)
SELECT pj.id, dm.user_id, CASE WHEN dm.user_id = pj.manager_id THEN 'LEAD' ELSE 'CONTRIBUTOR' END
FROM public.projects pj
JOIN public.department_members dm ON dm.department_id = pj.department_id
WHERE pj.code IN ('RED-MAG-12', 'DES-ID-2627', 'MED-TOURNOI', 'ADM-AG-2026')
ON CONFLICT (project_id, user_id) DO NOTHING;

-- Cross-department contributions to collective projects
INSERT INTO public.project_members (project_id, user_id, role_in_project)
SELECT pj.id, u.id, 'CONTRIBUTOR'
FROM public.projects pj, (VALUES
  ('MED-TOURNOI', 'a0000000-0000-4000-8000-000000000008'::uuid),
  ('MED-TOURNOI', 'a0000000-0000-4000-8000-000000000006'::uuid),
  ('RED-MAG-12',  'a0000000-0000-4000-8000-000000000012'::uuid),
  ('ADM-AG-2026', 'a0000000-0000-4000-8000-000000000003'::uuid)
) AS u(code, id)
WHERE pj.code = u.code
ON CONFLICT (project_id, user_id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 4. TASKS, ASSIGNEES, DELIVERABLES, COMMENTS
-- ----------------------------------------------------------------------------
DROP TABLE IF EXISTS demo_templates;
CREATE TEMP TABLE demo_templates (
  dept_code text, i int, title text, descr text, complexity int, hours numeric, skills text[], project_code text
);

INSERT INTO demo_templates VALUES
 ('REDACTION', 0, 'Rédiger l''article d''avant-match du derby', 'Article de 900 mots : enjeux, compositions probables, déclarations.', 3, 5, '{rédaction,journalisme}', 'RED-MAG-12'),
 ('REDACTION', 1, 'Communiqué officiel : nouveau partenariat', 'Communiqué bilingue validé par la direction avant diffusion presse.', 2, 3, '{communiqués,rédaction}', NULL),
 ('REDACTION', 2, 'Interview du capitaine — retranscription', 'Retranscrire, éditer et structurer l''interview de 25 minutes.', 3, 6, '{interviews,rédaction}', 'RED-MAG-12'),
 ('REDACTION', 3, 'Newsletter mensuelle des supporters', 'Sélection des temps forts du mois, agenda et appel à bénévoles.', 3, 6, '{rédaction,storytelling}', 'RED-MAG-12'),
 ('REDACTION', 4, 'Textes du carrousel Instagram « Top 5 buts »', 'Légendes courtes, hashtags et call-to-action.', 1, 2, '{réseaux sociaux}', NULL),
 ('REDACTION', 5, 'Traduction AR/FR du dossier de presse', 'Traduction fidèle de 12 pages, relecture croisée.', 4, 10, '{traduction ar/fr}', NULL),
 ('REDACTION', 6, 'Optimisation SEO des articles du site', 'Balises, méta-descriptions et maillage interne des 15 derniers articles.', 3, 8, '{seo}', NULL),
 ('REDACTION', 7, 'Script de la vidéo rétrospective', 'Voix off et découpage narratif de la rétrospective de la saison.', 4, 8, '{storytelling,rédaction}', 'RED-MAG-12'),
 ('REDACTION', 8, 'Compte rendu de l''assemblée des supporters', 'Synthèse des échanges et des propositions retenues.', 2, 4, '{rédaction}', NULL),
 ('REDACTION', 9, 'Guide de style éditorial 2027', 'Ton, règles typographiques, glossaire et exemples.', 5, 16, '{rédaction,seo}', 'RED-MAG-12'),
 ('REDACTION', 10, 'Portrait d''un ancien joueur (long format)', 'Entretien, recherche d''archives et rédaction de 2 000 mots.', 4, 12, '{journalisme,interviews}', 'RED-MAG-12'),
 ('REDACTION', 11, 'Calendrier éditorial du mois prochain', 'Planifier sujets, auteurs et dates de publication.', 2, 3, '{planning}', NULL),

 ('DESIGN_STUDIO', 0, 'Affiche officielle du derby', 'Affiche 50x70 + déclinaisons digitales, validation direction artistique.', 4, 10, '{affiches,photoshop}', NULL),
 ('DESIGN_STUDIO', 1, 'Visuels match day (stories + posts)', 'Pack de 8 visuels : annonce, compo, mi-temps, score final.', 3, 6, '{affiches,réseaux sociaux}', NULL),
 ('DESIGN_STUDIO', 2, 'Charte graphique saison 2026/27', 'Palette, typographies, grilles et règles d''usage du logo.', 5, 24, '{branding,illustrator}', 'DES-ID-2627'),
 ('DESIGN_STUDIO', 3, 'Maquette Figma de la page billetterie', 'Parcours mobile-first, états d''erreur et prototype cliquable.', 4, 14, '{figma,ui}', 'DES-ID-2627'),
 ('DESIGN_STUDIO', 4, 'Animation du logo pour l''intro vidéo', 'Animation de 4 secondes, export 4K + version carrée.', 4, 10, '{motion,after effects}', NULL),
 ('DESIGN_STUDIO', 5, 'Kit bannières partenaires', 'Formats web, réseaux sociaux et écran LED.', 2, 4, '{illustrator}', NULL),
 ('DESIGN_STUDIO', 6, 'Infographie statistiques de la saison', 'Infographie verticale lisible sur mobile.', 3, 6, '{illustrator}', NULL),
 ('DESIGN_STUDIO', 7, 'Mockups maillots supporters', '3 propositions de maillots avec mises en situation.', 3, 8, '{photoshop}', 'DES-ID-2627'),
 ('DESIGN_STUDIO', 8, 'Templates Canva pour la Rédaction', 'Templates citation, annonce et résultat.', 2, 5, '{branding}', 'DES-ID-2627'),
 ('DESIGN_STUDIO', 9, 'Couverture du magazine digital #12', 'Couverture + 2 pages d''ouverture.', 3, 7, '{affiches,photoshop}', 'RED-MAG-12'),
 ('DESIGN_STUDIO', 10, 'Badges et accréditations presse', 'Badges nominatifs avec QR code.', 2, 3, '{illustrator}', NULL),
 ('DESIGN_STUDIO', 11, 'Motion design annonce du mercato', 'Vidéo 15 s pour stories et Reels.', 4, 12, '{motion,after effects}', NULL),

 ('MEDIA', 0, 'Couverture photo du match amical', 'Couverture complète : avant-match, action, tribunes.', 3, 6, '{photographie,couverture événement}', 'MED-TOURNOI'),
 ('MEDIA', 1, 'Montage du best-of vidéo du mois', 'Best-of de 2 minutes, musique libre de droits, sous-titres.', 4, 12, '{montage,premiere pro}', NULL),
 ('MEDIA', 2, 'Reportage coulisses de l''entraînement', 'Reportage de 3 minutes avec interviews courtes.', 4, 10, '{vidéo,montage}', NULL),
 ('MEDIA', 3, 'Sélection & retouche de 40 photos', 'Tri, colorimétrie homogène et export web.', 3, 6, '{lightroom,photographie}', 'MED-TOURNOI'),
 ('MEDIA', 4, 'Publication planifiée de la semaine', 'Programmer les 10 publications de la semaine.', 2, 3, '{publication,planning}', NULL),
 ('MEDIA', 5, 'Live Instagram avant-match', 'Préparer le matériel, le déroulé et l''animation du live.', 3, 4, '{réseaux sociaux,vidéo}', NULL),
 ('MEDIA', 6, 'Interview vidéo du coach', 'Tournage 2 caméras, montage et sous-titrage.', 3, 6, '{vidéo,interviews}', NULL),
 ('MEDIA', 7, 'Archivage des rushes de la saison', 'Nommage, classement et sauvegarde double.', 2, 5, '{vidéo}', NULL),
 ('MEDIA', 8, 'Teaser vidéo de l''assemblée générale', 'Teaser 30 s pour mobiliser les membres.', 3, 7, '{montage}', 'ADM-AG-2026'),
 ('MEDIA', 9, 'Shooting portrait des joueurs', 'Portraits studio sur fond uni pour les fiches joueurs.', 4, 9, '{photographie}', 'MED-TOURNOI'),
 ('MEDIA', 10, 'Rapport statistiques réseaux sociaux', 'Portée, engagement et top publications du mois.', 2, 4, '{réseaux sociaux,planning}', NULL),
 ('MEDIA', 11, 'Couverture du tournoi inter-clubs (jour 1)', 'Photo + vidéo + publication en temps réel.', 5, 14, '{photographie,vidéo,couverture événement}', 'MED-TOURNOI'),

 ('ADMIN', 0, 'Préparer l''ordre du jour de l''AG', 'Recueillir les points des départements et finaliser l''ordre du jour.', 2, 3, '{coordination}', 'ADM-AG-2026'),
 ('ADMIN', 1, 'Mettre à jour le registre des membres', 'Vérifier les adhésions et coordonnées.', 2, 4, '{coordination}', NULL),
 ('ADMIN', 2, 'Consolider le rapport d''activité trimestriel', 'Compiler les rapports des départements.', 4, 10, '{planning}', 'ADM-AG-2026'),
 ('ADMIN', 3, 'Planifier les formations internes', 'Calendrier des ateliers (Figma, montage, rédaction web).', 3, 5, '{planning}', NULL);

DO $$
DECLARE
  tpl record;
  v_dept record;
  v_members uuid[];
  v_n int;
  v_task uuid;
  v_created timestamptz;
  v_deadline timestamptz;
  v_completed timestamptz;
  v_status text;
  v_progress int;
  v_delivered timestamptz;
  v_assignee uuid;
  v_second uuid;
  v_priority text;
  v_project uuid;
  v_exec uuid;
  v_scenario text;
  v_dn int;
BEGIN
  FOR tpl IN SELECT * FROM demo_templates ORDER BY dept_code, i LOOP
    SELECT d.id, d.coordinator_id INTO v_dept FROM public.departments d WHERE d.code = tpl.dept_code;
    SELECT array_agg(dm.user_id ORDER BY pr.full_name) INTO v_members
    FROM public.department_members dm JOIN public.profiles pr ON pr.id = dm.user_id
    WHERE dm.department_id = v_dept.id AND pr.role = 'MEMBER';
    IF v_members IS NULL THEN
      v_members := ARRAY[v_dept.coordinator_id];
    END IF;
    v_n := array_length(v_members, 1);
    SELECT count(*) INTO v_dn FROM demo_templates WHERE dept_code = tpl.dept_code;

    -- scenario by position in the department backlog
    IF v_dn = 4 THEN
      v_scenario := (ARRAY['done', 'progress', 'todo', 'done_late'])[tpl.i + 1];
    ELSE
      v_scenario := CASE
        WHEN tpl.i IN (2, 5) THEN 'done_late'
        WHEN tpl.i <= 6 THEN 'done'
        WHEN tpl.i = 7 THEN 'final_review'
        WHEN tpl.i = 8 THEN 'head_review'
        WHEN tpl.i = 9 THEN 'progress'
        WHEN tpl.i = 10 THEN 'at_risk'
        ELSE 'overdue' END;
      IF tpl.dept_code = 'REDACTION' AND tpl.i = 6 THEN v_scenario := 'revision'; END IF;
      IF tpl.dept_code = 'MEDIA' AND tpl.i = 5 THEN v_scenario := 'rejected'; END IF;
      IF tpl.dept_code = 'DESIGN_STUDIO' AND tpl.i = 6 THEN v_scenario := 'todo'; END IF;
    END IF;

    v_priority := CASE
      WHEN tpl.complexity >= 5 THEN 'CRITICAL'
      WHEN tpl.complexity = 4 THEN 'HIGH'
      WHEN tpl.complexity = 1 THEN 'LOW'
      ELSE 'MEDIUM' END;

    IF v_scenario IN ('done', 'done_late') THEN
      v_created := now() - ((63 - tpl.i * 8) || ' days')::interval - interval '3 hours';
      v_deadline := v_created + ((5 + tpl.complexity) || ' days')::interval;
      IF v_scenario = 'done' THEN
        v_delivered := v_deadline - ((12 + (random() * 30)::int) || ' hours')::interval;
      ELSE
        v_delivered := v_deadline + ((26 + (random() * 40)::int) || ' hours')::interval;
      END IF;
      v_completed := v_delivered + ((6 + (random() * 20)::int) || ' hours')::interval;
      v_status := CASE WHEN tpl.i % 3 = 0 THEN 'DONE' ELSE 'APPROVED' END;
      v_progress := 100;
    ELSIF v_scenario = 'final_review' THEN
      v_created := now() - interval '9 days'; v_deadline := now() + interval '2 days';
      v_status := 'SUPER_ADMIN_APPROVAL'; v_progress := 100; v_completed := NULL; v_delivered := now() - interval '1 day';
    ELSIF v_scenario = 'head_review' THEN
      v_created := now() - interval '7 days'; v_deadline := now() + interval '3 days';
      v_status := 'COORDINATOR_REVIEW'; v_progress := 90; v_completed := NULL; v_delivered := now() - interval '5 hours';
    ELSIF v_scenario = 'revision' THEN
      v_created := now() - interval '10 days'; v_deadline := now() + interval '4 days';
      v_status := 'REVISION_REQUIRED'; v_progress := 70; v_completed := NULL; v_delivered := now() - interval '2 days';
    ELSIF v_scenario = 'rejected' THEN
      v_created := now() - interval '20 days'; v_deadline := now() - interval '12 days';
      v_status := 'REJECTED'; v_progress := 40; v_completed := NULL; v_delivered := now() - interval '13 days';
    ELSIF v_scenario = 'progress' THEN
      v_created := now() - interval '5 days'; v_deadline := now() + interval '6 days';
      v_status := 'IN_PROGRESS'; v_progress := 55; v_completed := NULL; v_delivered := NULL;
    ELSIF v_scenario = 'at_risk' THEN
      v_created := now() - interval '8 days'; v_deadline := now() + interval '30 hours';
      v_status := 'IN_PROGRESS'; v_progress := 15; v_completed := NULL; v_delivered := NULL;
    ELSIF v_scenario = 'todo' THEN
      v_created := now() - interval '2 days'; v_deadline := now() + interval '12 days';
      v_status := 'TODO'; v_progress := 0; v_completed := NULL; v_delivered := NULL;
    ELSE -- overdue
      v_created := now() - interval '9 days'; v_deadline := now() - interval '2 days';
      v_status := 'TODO'; v_progress := 0; v_completed := NULL; v_delivered := NULL;
    END IF;

    SELECT id INTO v_project FROM public.projects WHERE code = tpl.project_code;

    INSERT INTO public.tasks (
      project_id, department_id, title, description, acceptance_criteria, priority, status,
      start_date, deadline, created_by, coordinator_id, created_at, updated_at,
      complexity, estimated_hours, progress, required_skills, completed_at
    ) VALUES (
      v_project, v_dept.id, tpl.title, tpl.descr,
      'Livrable conforme au brief, relu et validé par le chef de département.',
      v_priority, v_status, (v_created + interval '1 day')::date, v_deadline,
      v_dept.coordinator_id, v_dept.coordinator_id, v_created,
      COALESCE(v_completed, v_delivered, v_created + interval '1 day'),
      tpl.complexity, tpl.hours, v_progress, tpl.skills, v_completed
    ) RETURNING id INTO v_task;

    -- Hamza (Design) is deliberately overloaded in the demo
    v_assignee := CASE
      WHEN tpl.dept_code = 'DESIGN_STUDIO' AND v_scenario IN ('progress', 'at_risk', 'overdue', 'todo')
        THEN 'a0000000-0000-4000-8000-000000000008'::uuid
      ELSE v_members[1 + (tpl.i % v_n)] END;
    INSERT INTO public.task_assignees (task_id, user_id, assigned_at)
    VALUES (v_task, v_assignee, v_created + interval '10 minutes');
    IF tpl.complexity >= 4 AND v_n > 1 THEN
      v_second := v_members[1 + ((tpl.i + 1) % v_n)];
      IF v_second <> v_assignee THEN
        INSERT INTO public.task_assignees (task_id, user_id, assigned_at)
        VALUES (v_task, v_second, v_created + interval '12 minutes');
      END IF;
    END IF;

    v_exec := CASE WHEN tpl.i % 2 = 0 THEN 'a0000000-0000-4000-8000-000000000002'::uuid
                   ELSE 'a0000000-0000-4000-8000-000000000001'::uuid END;

    -- Deliverables & approval history
    IF v_delivered IS NOT NULL THEN
      IF v_scenario IN ('done', 'done_late') AND tpl.i IN (1, 4) THEN
        INSERT INTO public.task_submissions (task_id, submitted_by, version, title, description, file_urls, status,
          coordinateur_notes, reviewed_by_coordinator_at, coordinator_id, created_at, updated_at)
        VALUES (v_task, v_assignee, 1, 'Version 1 — ' || tpl.title, 'Première proposition soumise pour relecture.',
          '["https://drive.google.com/demo/v1"]'::jsonb, 'REVISION_REQUIRED',
          'Bon début, merci d''ajuster la mise en forme et de vérifier les sources.',
          v_delivered + interval '4 hours', v_dept.coordinator_id, v_delivered, v_delivered + interval '4 hours');
        INSERT INTO public.task_submissions (task_id, submitted_by, version, title, description, file_urls, status,
          coordinateur_notes, reviewed_by_coordinator_at, coordinator_id, super_admin_notes, approved_by_super_admin_at,
          super_admin_id, is_locked, created_at, updated_at)
        VALUES (v_task, v_assignee, 2, 'Version 2 — ' || tpl.title, 'Version corrigée selon les remarques.',
          '["https://drive.google.com/demo/v2"]'::jsonb, 'APPROVED', 'Corrections intégrées, je valide.',
          v_completed - interval '3 hours', v_dept.coordinator_id, 'Validé, merci à l''équipe.', v_completed,
          v_exec, true, v_delivered + interval '20 hours', v_completed);
        INSERT INTO public.approval_history (submission_id, task_id, actor_id, action, decision_reason, created_at)
        SELECT s.id, v_task, v_dept.coordinator_id, 'COORDINATOR_REQUESTED_REVISION', s.coordinateur_notes, s.updated_at
        FROM public.task_submissions s WHERE s.task_id = v_task AND s.version = 1;
      ELSIF v_scenario IN ('done', 'done_late') THEN
        INSERT INTO public.task_submissions (task_id, submitted_by, version, title, description, file_urls, status,
          coordinateur_notes, reviewed_by_coordinator_at, coordinator_id, super_admin_notes, approved_by_super_admin_at,
          super_admin_id, is_locked, created_at, updated_at)
        VALUES (v_task, v_assignee, 1, 'Livrable — ' || tpl.title, 'Livrable final prêt à être publié.',
          '["https://drive.google.com/demo/final"]'::jsonb, 'APPROVED', 'Conforme au brief.',
          v_completed - interval '4 hours', v_dept.coordinator_id, 'Validation finale accordée.', v_completed,
          v_exec, true, v_delivered, v_completed);
      ELSIF v_scenario = 'final_review' THEN
        INSERT INTO public.task_submissions (task_id, submitted_by, version, title, description, file_urls, status,
          coordinateur_notes, reviewed_by_coordinator_at, coordinator_id, created_at, updated_at)
        VALUES (v_task, v_assignee, 1, 'Livrable — ' || tpl.title, 'Livrable complet, validé par le chef de département.',
          '["https://drive.google.com/demo/review"]'::jsonb, 'PENDING_SUPER_ADMIN', 'Très bon travail, à valider.',
          now() - interval '6 hours', v_dept.coordinator_id, v_delivered, now() - interval '6 hours');
      ELSIF v_scenario = 'head_review' THEN
        INSERT INTO public.task_submissions (task_id, submitted_by, version, title, description, file_urls, status, created_at, updated_at)
        VALUES (v_task, v_assignee, 1, 'Livrable — ' || tpl.title, 'Livrable soumis pour validation.',
          '["https://drive.google.com/demo/pending"]'::jsonb, 'PENDING_COORDINATOR', v_delivered, v_delivered);
      ELSIF v_scenario = 'revision' THEN
        INSERT INTO public.task_submissions (task_id, submitted_by, version, title, description, file_urls, status,
          coordinateur_notes, reviewed_by_coordinator_at, coordinator_id, created_at, updated_at)
        VALUES (v_task, v_assignee, 1, 'Version 1 — ' || tpl.title, 'Première version des optimisations.',
          '[]'::jsonb, 'REVISION_REQUIRED', 'Il manque les méta-descriptions de 6 articles.',
          now() - interval '1 day', v_dept.coordinator_id, v_delivered, now() - interval '1 day');
      ELSIF v_scenario = 'rejected' THEN
        INSERT INTO public.task_submissions (task_id, submitted_by, version, title, description, file_urls, status,
          super_admin_notes, super_admin_id, created_at, updated_at)
        VALUES (v_task, v_assignee, 1, 'Livrable — ' || tpl.title, 'Déroulé du live.',
          '[]'::jsonb, 'REJECTED', 'Le live a été annulé par la direction (conditions météo).',
          'a0000000-0000-4000-8000-000000000002', v_delivered, v_delivered + interval '1 day');
      END IF;
    END IF;

    -- Conversations on active work
    IF v_scenario IN ('progress', 'at_risk', 'head_review', 'revision', 'overdue') THEN
      INSERT INTO public.task_comments (task_id, user_id, content, mentions, created_at, updated_at)
      VALUES (v_task, v_dept.coordinator_id,
        '@' || (SELECT full_name FROM public.profiles WHERE id = v_assignee) ||
        CASE v_scenario
          WHEN 'at_risk' THEN ' la deadline approche, peux-tu partager un premier jet aujourd''hui ?'
          WHEN 'overdue' THEN ' cette tâche est en retard, quel est le blocage ?'
          WHEN 'revision' THEN ' merci de reprendre les points listés dans la revue.'
          ELSE ' pense à joindre les sources dans le livrable.' END,
        ARRAY[v_assignee], v_created + interval '2 days', v_created + interval '2 days');
      INSERT INTO public.task_comments (task_id, user_id, content, created_at, updated_at)
      VALUES (v_task, v_assignee,
        CASE v_scenario
          WHEN 'overdue' THEN 'Désolé, j''attends encore les éléments du partenaire. Je relance aujourd''hui.'
          WHEN 'at_risk' THEN 'Oui, je partage une première version ce soir.'
          ELSE 'C''est noté, merci !' END,
        v_created + interval '2 days 3 hours', v_created + interval '2 days 3 hours');
    END IF;
  END LOOP;
END
$$;

-- Extra urgent requests landing on Hamza (makes the overload detector visible)
DO $$
DECLARE v_task uuid; v_dept uuid; v_head uuid; r record;
BEGIN
  SELECT id, coordinator_id INTO v_dept, v_head FROM public.departments WHERE code = 'DESIGN_STUDIO';
  FOR r IN SELECT * FROM (VALUES
    ('Déclinaisons de l''affiche derby (écrans LED)', 'TODO', 0, interval '2 days', 3, 8),
    ('Retouches des visuels sponsor', 'IN_PROGRESS', 20, interval '4 days', 3, 6)
  ) AS x(title, status, progress, due, complexity, hours) LOOP
    INSERT INTO public.tasks (department_id, title, description, priority, status, deadline, created_by, coordinator_id,
      created_at, updated_at, complexity, estimated_hours, progress, required_skills)
    VALUES (v_dept, r.title, 'Demande urgente du partenaire principal.', 'HIGH', r.status, now() + r.due, v_head, v_head,
      now() - interval '1 day', now() - interval '1 day', r.complexity, r.hours, r.progress, '{affiches,photoshop}')
    RETURNING id INTO v_task;
    INSERT INTO public.task_assignees (task_id, user_id, assigned_at)
    VALUES (v_task, 'a0000000-0000-4000-8000-000000000008', now() - interval '1 day');
  END LOOP;
END
$$;

-- ----------------------------------------------------------------------------
-- 5. MEETINGS, ATTENDANCE, MINUTES, DECISIONS
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  v_dept record;
  w int;
  v_meeting uuid;
  v_when timestamptz;
  v_member record;
  j int;
  v_task uuid;
  v_decision uuid;
BEGIN
  FOR v_dept IN
    SELECT d.id, d.code, d.name, d.coordinator_id,
           CASE d.code WHEN 'REDACTION' THEN 0 WHEN 'DESIGN_STUDIO' THEN 1 ELSE 2 END AS dow,
           CASE d.code WHEN 'REDACTION' THEN 10 WHEN 'DESIGN_STUDIO' THEN 14 ELSE 18 END AS hour
    FROM public.departments d WHERE d.code IN ('REDACTION', 'DESIGN_STUDIO', 'MEDIA')
  LOOP
    -- 6 past weekly meetings + next week's meeting
    FOR w IN -6..1 LOOP
      v_when := date_trunc('week', now()) + (w * 7 + v_dept.dow) * interval '1 day' + v_dept.hour * interval '1 hour';
      INSERT INTO public.meetings (title, description, department_id, scheduled_at, duration_min, location, meeting_link,
        agenda, objectives, status, created_by, created_at)
      VALUES (
        'Réunion hebdomadaire — ' || v_dept.name,
        'Point d''avancement hebdomadaire du département ' || v_dept.name || '.',
        v_dept.id, v_when, 60, 'Local UEC — salle digitale', 'https://meet.google.com/demo-' || lower(v_dept.code),
        jsonb_build_array('Tour de table des tâches en cours', 'Points bloquants', 'Planning de la semaine', 'Divers'),
        'Aligner les priorités de la semaine, lever les blocages et répartir la charge.',
        CASE WHEN v_when < now() THEN 'COMPLETED' ELSE 'SCHEDULED' END,
        v_dept.coordinator_id, v_when - interval '5 days'
      ) RETURNING id INTO v_meeting;

      j := 0;
      FOR v_member IN
        SELECT dm.user_id FROM public.department_members dm WHERE dm.department_id = v_dept.id ORDER BY dm.user_id
      LOOP
        j := j + 1;
        INSERT INTO public.meeting_attendees (meeting_id, user_id, status)
        VALUES (v_meeting, v_member.user_id,
          CASE
            WHEN v_when >= now() THEN CASE WHEN j % 3 = 0 THEN 'INVITED' ELSE 'ACCEPTED' END
            WHEN v_member.user_id = v_dept.coordinator_id THEN 'ATTENDED'
            WHEN (w + j) % 5 = 0 THEN 'ABSENT'
            WHEN (w + j) % 7 = 0 THEN 'EXCUSED'
            ELSE 'ATTENDED' END)
        ON CONFLICT (meeting_id, user_id) DO NOTHING;
      END LOOP;

      IF w IN (-2, -1) THEN
        INSERT INTO public.meeting_minutes (meeting_id, recorded_by, content, decisions, action_items, created_at)
        VALUES (v_meeting, v_dept.coordinator_id,
          'Revue des tâches de la semaine. Les livrables en retard ont été identifiés et la charge a été rééquilibrée. '
          || 'L''équipe a validé le planning de publication et les priorités pour le tournoi.',
          '[]'::jsonb, '[]'::jsonb, v_when + interval '2 hours');

        -- Decision already executed through a generated task
        INSERT INTO public.meeting_decisions (meeting_id, content, responsible_id, due_date, status, created_by, created_at)
        VALUES (v_meeting,
          CASE v_dept.code
            WHEN 'REDACTION' THEN 'Publier un récapitulatif hebdomadaire chaque lundi'
            WHEN 'DESIGN_STUDIO' THEN 'Uniformiser les templates de stories avec la nouvelle charte'
            ELSE 'Mettre en place une check-list matériel avant chaque couverture' END
            || CASE WHEN w = -1 THEN ' (suivi)' ELSE '' END,
          (SELECT dm.user_id FROM public.department_members dm JOIN public.profiles p ON p.id = dm.user_id
            WHERE dm.department_id = v_dept.id AND p.role = 'MEMBER' ORDER BY p.full_name OFFSET (w + 2) LIMIT 1),
          (v_when + interval '7 days')::date,
          CASE WHEN w = -2 THEN 'DONE' ELSE 'IN_PROGRESS' END,
          v_dept.coordinator_id, v_when + interval '2 hours')
        RETURNING id INTO v_decision;

        IF w = -2 THEN
          INSERT INTO public.tasks (department_id, title, description, priority, status, deadline, created_by, coordinator_id,
            created_at, updated_at, complexity, estimated_hours, progress, completed_at, meeting_decision_id)
          SELECT v_dept.id, 'Décision réunion : ' || md.content, 'Tâche générée automatiquement depuis la réunion.',
            'MEDIUM', 'DONE', v_when + interval '6 days', v_dept.coordinator_id, v_dept.coordinator_id,
            v_when + interval '3 hours', v_when + interval '5 days', 2, 3, 100, v_when + interval '5 days', md.id
          FROM public.meeting_decisions md WHERE md.id = v_decision
          RETURNING id INTO v_task;
          INSERT INTO public.task_assignees (task_id, user_id, assigned_at)
          SELECT v_task, md.responsible_id, v_when + interval '3 hours' FROM public.meeting_decisions md
          WHERE md.id = v_decision AND md.responsible_id IS NOT NULL;
          INSERT INTO public.task_submissions (task_id, submitted_by, version, title, description, status, is_locked,
            coordinator_id, super_admin_id, approved_by_super_admin_at, created_at, updated_at)
          SELECT v_task, md.responsible_id, 1, 'Exécution de la décision', 'Décision mise en œuvre.', 'APPROVED', true,
            v_dept.coordinator_id, 'a0000000-0000-4000-8000-000000000002', v_when + interval '5 days',
            v_when + interval '4 days', v_when + interval '5 days'
          FROM public.meeting_decisions md WHERE md.id = v_decision AND md.responsible_id IS NOT NULL;
          UPDATE public.meeting_decisions SET task_id = v_task WHERE id = v_decision;
        END IF;

        -- Decision NOT executed and past its due date (meeting assistant follow-up)
        IF w = -2 THEN
          INSERT INTO public.meeting_decisions (meeting_id, content, responsible_id, due_date, status, created_by, created_at)
          VALUES (v_meeting,
            CASE v_dept.code
              WHEN 'REDACTION' THEN 'Finaliser la liste des interviews du magazine'
              WHEN 'DESIGN_STUDIO' THEN 'Livrer la bibliothèque d''icônes de la nouvelle charte'
              ELSE 'Former Rim au montage vertical pour les Reels' END,
            (SELECT dm.user_id FROM public.department_members dm JOIN public.profiles p ON p.id = dm.user_id
              WHERE dm.department_id = v_dept.id AND p.role = 'MEMBER' ORDER BY p.full_name DESC LIMIT 1),
            (v_when + interval '6 days')::date, 'PENDING', v_dept.coordinator_id, v_when + interval '2 hours');
        END IF;
      END IF;
    END LOOP;
  END LOOP;

  -- General leadership meeting (next Friday) and the annual general assembly
  INSERT INTO public.meetings (id, title, description, department_id, scheduled_at, duration_min, location, agenda, objectives, status, created_by, created_at)
  VALUES
   ('c0000000-0000-4000-8000-000000000001', 'Comité de pilotage du Pôle Digital',
    'Revue mensuelle des indicateurs de performance de chaque département.',
    (SELECT id FROM public.departments WHERE code = 'ADMIN'),
    date_trunc('week', now()) + interval '4 days 16 hours', 90, 'Siège UEC',
    '["Indicateurs du mois", "Charge et recrutements", "Préparation de l''AG"]'::jsonb,
    'Arbitrer les priorités inter-départements et valider le plan du mois prochain.',
    CASE WHEN date_trunc('week', now()) + interval '4 days 16 hours' < now() THEN 'COMPLETED' ELSE 'SCHEDULED' END,
    'a0000000-0000-4000-8000-000000000002', now() - interval '6 days'),
   ('c0000000-0000-4000-8000-000000000002', 'Assemblée générale annuelle',
    'Assemblée générale de l''équipe Digital : bilan de la saison et perspectives.',
    (SELECT id FROM public.departments WHERE code = 'ADMIN'),
    date_trunc('day', now()) + interval '19 days 15 hours', 180, 'Amphithéâtre — campus',
    '["Rapport moral", "Rapport d''activité", "Vote du plan 2027", "Questions diverses"]'::jsonb,
    'Présenter le bilan, voter les orientations 2027 et renouveler les responsables.',
    'SCHEDULED', 'a0000000-0000-4000-8000-000000000015', now() - interval '2 days')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.meeting_attendees (meeting_id, user_id, status)
  SELECT 'c0000000-0000-4000-8000-000000000001', p.id, 'ACCEPTED'
  FROM public.profiles p WHERE p.role IN ('SUPER_ADMIN', 'MANAGER', 'COORDINATOR') AND p.email LIKE '%@demo.uec.tn'
  ON CONFLICT DO NOTHING;
  INSERT INTO public.meeting_attendees (meeting_id, user_id, status)
  SELECT 'c0000000-0000-4000-8000-000000000002', p.id,
         CASE WHEN p.role = 'MEMBER' THEN 'INVITED' ELSE 'ACCEPTED' END
  FROM public.profiles p WHERE p.email LIKE '%@demo.uec.tn'
  ON CONFLICT DO NOTHING;
END
$$;

-- ----------------------------------------------------------------------------
-- 6. EVALUATIONS (monthly for last month, weekly for last week)
-- ----------------------------------------------------------------------------
INSERT INTO public.evaluations (user_id, evaluator_id, department_id, period_type, period_start, period_end,
  quality_score, collaboration_score, autonomy_score, objective_score, final_score, metrics,
  strengths, improvements, comment, created_at)
SELECT p.id, d.coordinator_id, d.id, 'MONTHLY',
  (date_trunc('month', now()) - interval '1 month')::date,
  (date_trunc('month', now()) - interval '1 day')::date,
  3 + (abs(hashtext(p.full_name)) % 3),
  3 + (abs(hashtext(p.email)) % 3),
  2 + (abs(hashtext(p.full_name || 'a')) % 4),
  55 + (abs(hashtext(p.email || 'o')) % 40),
  58 + (abs(hashtext(p.email || 'f')) % 38),
  jsonb_build_object('source', 'demo'),
  (ARRAY['Rigueur et respect des délais', 'Créativité des propositions', 'Excellente communication avec l''équipe',
         'Qualité constante des livrables'])[1 + abs(hashtext(p.full_name)) % 4],
  (ARRAY['Anticiper davantage les points bloquants', 'Documenter les sources plus systématiquement',
         'Mieux estimer la charge des tâches complexes', 'Partager plus tôt les versions de travail'])[1 + abs(hashtext(p.email)) % 4],
  'Évaluation mensuelle réalisée lors de l''entretien individuel.',
  date_trunc('month', now()) + interval '1 day'
FROM public.profiles p
JOIN public.department_members dm ON dm.user_id = p.id
JOIN public.departments d ON d.id = dm.department_id AND d.code IN ('REDACTION', 'DESIGN_STUDIO', 'MEDIA')
WHERE p.role = 'MEMBER' AND p.email LIKE '%@demo.uec.tn'
ON CONFLICT (user_id, period_type, period_start) DO NOTHING;

INSERT INTO public.evaluations (user_id, evaluator_id, department_id, period_type, period_start, period_end,
  quality_score, collaboration_score, autonomy_score, objective_score, final_score, metrics, strengths, improvements, created_at)
SELECT p.id, d.coordinator_id, d.id, 'WEEKLY',
  (date_trunc('week', now()) - interval '7 days')::date,
  (date_trunc('week', now()) - interval '1 day')::date,
  3 + (abs(hashtext(p.full_name || 'w')) % 3), 4, 3,
  60 + (abs(hashtext(p.email || 'w')) % 35), 62 + (abs(hashtext(p.email || 'x')) % 33),
  jsonb_build_object('source', 'demo'),
  'Bonne réactivité sur les demandes urgentes', 'Mieux répartir l''effort sur la semaine',
  date_trunc('week', now()) + interval '9 hours'
FROM public.profiles p
JOIN public.department_members dm ON dm.user_id = p.id
JOIN public.departments d ON d.id = dm.department_id AND d.code = 'DESIGN_STUDIO'
WHERE p.role = 'MEMBER' AND p.email LIKE '%@demo.uec.tn'
ON CONFLICT (user_id, period_type, period_start) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 6b. STAFF — tasks handed out directly by the administration
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  v_staff uuid := 'a0000000-0000-4000-8000-000000000016';
  v_admin_dept uuid;
  v_task uuid;
  r record;
BEGIN
  SELECT id INTO v_admin_dept FROM public.departments WHERE code = 'ADMIN';
  FOR r IN SELECT * FROM (VALUES
    -- title, description, status, progress, created (days ago), deadline (days), completed (days ago), complexity, hours, priority, creator idx
    ('Logistique de l''assemblée générale', 'Réserver la salle, le matériel son et organiser l''accueil des membres.', 'IN_PROGRESS', 40, 6, 3::numeric, NULL::numeric, 3, 6, 'HIGH', 1),
    ('Badges et liste d''émargement de l''AG', 'Imprimer les badges et préparer la liste d''émargement par département.', 'TODO', 0, 2, 6, NULL, 2, 3, 'MEDIUM', 2),
    ('Inventaire du matériel du local', 'Recenser le matériel (caméras, micros, trépieds) et signaler les pièces manquantes.', 'IN_PROGRESS', 75, 9, -1, NULL, 2, 4, 'MEDIUM', 2),
    ('Accueil des invités du tournoi', 'Coordonner l''accueil des invités et des partenaires le jour J.', 'COORDINATOR_REVIEW', 100, 12, 1, NULL, 3, 5, 'HIGH', 1),
    ('Commande des fournitures du trimestre', 'Comparer trois devis et passer la commande validée.', 'APPROVED', 100, 40, -30, 31, 2, 3, 'LOW', 2),
    ('Organisation de la journée d''intégration', 'Programme, réservations et communication interne de la journée.', 'APPROVED', 100, 28, -18, 19, 4, 10, 'HIGH', 1)
  ) AS t(title, descr, status, progress, created_ago, deadline_in, completed_ago, complexity, hours, priority, creator)
  LOOP
    INSERT INTO public.tasks (
      department_id, title, description, acceptance_criteria, priority, status, start_date, deadline,
      created_by, coordinator_id, created_at, updated_at, complexity, estimated_hours, progress, required_skills, completed_at
    ) VALUES (
      v_admin_dept, r.title, r.descr, 'Tâche confiée par l''administration — compte rendu attendu à la clôture.',
      r.priority, r.status, (now() - (r.created_ago || ' days')::interval)::date,
      now() + (r.deadline_in || ' days')::interval,
      ('a0000000-0000-4000-8000-00000000000' || r.creator)::uuid,
      (SELECT coordinator_id FROM public.departments WHERE id = v_admin_dept),
      now() - (r.created_ago || ' days')::interval,
      now() - (COALESCE(r.completed_ago, 0) || ' days')::interval,
      r.complexity, r.hours, r.progress, '{logistique}',
      CASE WHEN r.completed_ago IS NULL THEN NULL ELSE now() - (r.completed_ago || ' days')::interval END
    ) RETURNING id INTO v_task;
    INSERT INTO public.task_assignees (task_id, user_id, assigned_at)
    VALUES (v_task, v_staff, now() - (r.created_ago || ' days')::interval + interval '10 minutes');
    IF r.status = 'COORDINATOR_REVIEW' THEN
      INSERT INTO public.task_submissions (task_id, submitted_by, title, description, status, created_at)
      VALUES (v_task, v_staff, 'Compte rendu de l''accueil', 'Liste des invités accueillis et points d''amélioration.', 'PENDING_COORDINATOR', now() - interval '6 hours');
    END IF;
  END LOOP;

  INSERT INTO public.evaluations (user_id, evaluator_id, department_id, period_type, period_start, period_end,
    quality_score, collaboration_score, autonomy_score, objective_score, final_score, metrics,
    strengths, improvements, comment, created_at)
  VALUES (v_staff, 'a0000000-0000-4000-8000-000000000002', NULL, 'MONTHLY',
    (date_trunc('month', now()) - interval '1 month')::date,
    (date_trunc('month', now()) - interval '1 day')::date,
    4, 5, 4, 74, 79.4, jsonb_build_object('source', 'demo'),
    'Très fiable sur la logistique et toujours disponible le jour J',
    'Prévenir plus tôt quand une tâche risque de prendre du retard',
    'Bon mois : la journée d''intégration a été un succès.',
    date_trunc('month', now()) + interval '1 day')
  ON CONFLICT (user_id, period_type, period_start) DO NOTHING;
END
$$;

-- ----------------------------------------------------------------------------
-- 7. ANNOUNCEMENTS & DOCUMENT FOLDERS
-- ----------------------------------------------------------------------------
INSERT INTO public.announcements (title, content, author_id, target_audience, department_id, priority, is_pinned, published_at)
VALUES
 ('Bienvenue sur Digital Manager',
  'La plateforme centralise désormais nos tâches, réunions, documents et évaluations. Pensez à compléter votre profil (fonction et compétences) pour bénéficier des suggestions d''attribution.',
  'a0000000-0000-4000-8000-000000000001', 'ALL', NULL, 'IMPORTANT', true, now() - interval '20 days'),
 ('Derby : planning de couverture',
  'Briefing obligatoire jeudi 18h. Rédaction, Design et Media : merci de confirmer vos disponibilités dans la réunion associée.',
  'a0000000-0000-4000-8000-000000000002', 'ALL', NULL, 'URGENT', false, now() - interval '2 days'),
 ('Nouveaux templates disponibles',
  'Les templates de stories de la nouvelle charte sont disponibles dans Documents › Design › Charte graphique.',
  'a0000000-0000-4000-8000-000000000007', 'DEPARTMENT', (SELECT id FROM public.departments WHERE code = 'DESIGN_STUDIO'),
  'NORMAL', false, now() - interval '5 days');

INSERT INTO public.document_folders (id, name, parent_id, department_id, created_by) VALUES
 ('f0000000-0000-4000-8000-000000000001', 'Rédaction', NULL, (SELECT id FROM public.departments WHERE code = 'REDACTION'), 'a0000000-0000-4000-8000-000000000003'),
 ('f0000000-0000-4000-8000-000000000002', 'Design', NULL, (SELECT id FROM public.departments WHERE code = 'DESIGN_STUDIO'), 'a0000000-0000-4000-8000-000000000007'),
 ('f0000000-0000-4000-8000-000000000003', 'Media', NULL, (SELECT id FROM public.departments WHERE code = 'MEDIA'), 'a0000000-0000-4000-8000-000000000011'),
 ('f0000000-0000-4000-8000-000000000004', 'Administration', NULL, (SELECT id FROM public.departments WHERE code = 'ADMIN'), 'a0000000-0000-4000-8000-000000000015'),
 ('f0000000-0000-4000-8000-000000000011', 'Articles', 'f0000000-0000-4000-8000-000000000001', (SELECT id FROM public.departments WHERE code = 'REDACTION'), 'a0000000-0000-4000-8000-000000000003'),
 ('f0000000-0000-4000-8000-000000000012', 'Communiqués', 'f0000000-0000-4000-8000-000000000001', (SELECT id FROM public.departments WHERE code = 'REDACTION'), 'a0000000-0000-4000-8000-000000000003'),
 ('f0000000-0000-4000-8000-000000000021', 'Charte graphique', 'f0000000-0000-4000-8000-000000000002', (SELECT id FROM public.departments WHERE code = 'DESIGN_STUDIO'), 'a0000000-0000-4000-8000-000000000007'),
 ('f0000000-0000-4000-8000-000000000022', 'Affiches', 'f0000000-0000-4000-8000-000000000002', (SELECT id FROM public.departments WHERE code = 'DESIGN_STUDIO'), 'a0000000-0000-4000-8000-000000000007'),
 ('f0000000-0000-4000-8000-000000000031', 'Photos événements', 'f0000000-0000-4000-8000-000000000003', (SELECT id FROM public.departments WHERE code = 'MEDIA'), 'a0000000-0000-4000-8000-000000000011'),
 ('f0000000-0000-4000-8000-000000000032', 'Vidéos', 'f0000000-0000-4000-8000-000000000003', (SELECT id FROM public.departments WHERE code = 'MEDIA'), 'a0000000-0000-4000-8000-000000000011'),
 ('f0000000-0000-4000-8000-000000000041', 'PV & rapports', 'f0000000-0000-4000-8000-000000000004', (SELECT id FROM public.departments WHERE code = 'ADMIN'), 'a0000000-0000-4000-8000-000000000015')
ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 8. BACK-DATED ACTIVITY JOURNAL (coherent with the generated history)
-- ----------------------------------------------------------------------------
INSERT INTO public.activity_logs (actor_id, action, entity_type, entity_id, department_id, details, created_at)
SELECT t.created_by, 'TASK_CREATED', 'task', t.id::text, t.department_id,
       jsonb_build_object('title', t.title, 'priority', t.priority, 'deadline', t.deadline), t.created_at
FROM public.tasks t JOIN public.profiles p ON p.id = t.created_by WHERE p.email LIKE '%@demo.uec.tn';

INSERT INTO public.activity_logs (actor_id, action, entity_type, entity_id, department_id, details, created_at)
SELECT t.created_by, 'TASK_ASSIGNED', 'task', t.id::text, t.department_id,
       jsonb_build_object('title', t.title, 'assignee_id', ta.user_id), ta.assigned_at
FROM public.tasks t JOIN public.task_assignees ta ON ta.task_id = t.id
JOIN public.profiles p ON p.id = t.created_by WHERE p.email LIKE '%@demo.uec.tn';

INSERT INTO public.activity_logs (actor_id, action, entity_type, entity_id, department_id, details, created_at)
SELECT s.submitted_by, 'DELIVERABLE_SUBMITTED', 'task', t.id::text, t.department_id,
       jsonb_build_object('title', t.title, 'version', s.version), s.created_at
FROM public.task_submissions s JOIN public.tasks t ON t.id = s.task_id
JOIN public.profiles p ON p.id = s.submitted_by WHERE p.email LIKE '%@demo.uec.tn';

INSERT INTO public.activity_logs (actor_id, action, entity_type, entity_id, department_id, details, created_at)
SELECT COALESCE(s.super_admin_id, 'a0000000-0000-4000-8000-000000000002'), 'TASK_VALIDATED', 'task', t.id::text, t.department_id,
       jsonb_build_object('title', t.title, 'from', 'SUPER_ADMIN_APPROVAL', 'to', t.status), t.completed_at
FROM public.tasks t
LEFT JOIN LATERAL (SELECT super_admin_id FROM public.task_submissions WHERE task_id = t.id AND status = 'APPROVED' LIMIT 1) s ON true
WHERE t.completed_at IS NOT NULL;

INSERT INTO public.activity_logs (actor_id, action, entity_type, entity_id, department_id, details, created_at)
SELECT 'a0000000-0000-4000-8000-000000000002', 'TASK_REJECTED', 'task', t.id::text, t.department_id,
       jsonb_build_object('title', t.title, 'from', 'COORDINATOR_REVIEW', 'to', 'REJECTED'), t.updated_at
FROM public.tasks t WHERE t.status = 'REJECTED';

INSERT INTO public.activity_logs (actor_id, action, entity_type, entity_id, department_id, details, created_at)
SELECT c.user_id, 'COMMENT_CREATED', 'task', c.task_id::text, t.department_id,
       jsonb_build_object('label', left(c.content, 160)), c.created_at
FROM public.task_comments c JOIN public.tasks t ON t.id = c.task_id;

INSERT INTO public.activity_logs (actor_id, action, entity_type, entity_id, department_id, details, created_at)
SELECT m.created_by, 'MEETING_CREATED', 'meeting', m.id::text, m.department_id,
       jsonb_build_object('label', m.title), m.created_at
FROM public.meetings m JOIN public.profiles p ON p.id = m.created_by WHERE p.email LIKE '%@demo.uec.tn';

INSERT INTO public.activity_logs (actor_id, action, entity_type, entity_id, department_id, details, created_at)
SELECT e.evaluator_id, 'EVALUATION_CREATED', 'evaluation', e.id::text, e.department_id,
       jsonb_build_object('label', e.period_type || ' ' || e.period_start), e.created_at
FROM public.evaluations e;

-- ----------------------------------------------------------------------------
-- 9. RE-ENABLE TRIGGERS + CURRENT NOTIFICATIONS
-- ----------------------------------------------------------------------------
ALTER TABLE public.tasks ENABLE TRIGGER trg_journal_tasks;
ALTER TABLE public.tasks ENABLE TRIGGER trg_notify_task_change;
ALTER TABLE public.task_assignees ENABLE TRIGGER trg_notify_task_assignment;
ALTER TABLE public.task_comments ENABLE TRIGGER trg_notify_task_comment;
ALTER TABLE public.task_comments ENABLE TRIGGER trg_journal_comments;
ALTER TABLE public.meetings ENABLE TRIGGER trg_journal_meetings;
ALTER TABLE public.meeting_attendees ENABLE TRIGGER trg_notify_meeting_invite;
ALTER TABLE public.meeting_decisions ENABLE TRIGGER trg_notify_decision_owner;
ALTER TABLE public.meeting_decisions ENABLE TRIGGER trg_journal_decisions;
ALTER TABLE public.evaluations ENABLE TRIGGER trg_notify_evaluation;
ALTER TABLE public.evaluations ENABLE TRIGGER trg_journal_evaluations;
ALTER TABLE public.announcements ENABLE TRIGGER trg_notify_announcement;

-- A handful of realistic, already-read notifications
INSERT INTO public.notifications (user_id, title, message, type, link, is_read, metadata, created_at)
SELECT ta.user_id, 'Nouvelle tâche attribuée', format('Vous avez été assigné(e) à « %s »', t.title), 'TASK_ASSIGNED',
       '/dashboard/tasks/' || t.id, t.status IN ('APPROVED', 'DONE'), jsonb_build_object('task_id', t.id), ta.assigned_at
FROM public.task_assignees ta JOIN public.tasks t ON t.id = ta.task_id
WHERE t.created_at > now() - interval '21 days';

INSERT INTO public.notifications (user_id, title, message, type, link, is_read, metadata, created_at)
SELECT d.coordinator_id, 'Livrable à valider', format('« %s » attend votre validation.', t.title), 'VALIDATION_REQUEST',
       '/dashboard/tasks/' || t.id, false, jsonb_build_object('task_id', t.id), now() - interval '5 hours'
FROM public.tasks t JOIN public.departments d ON d.id = t.department_id
WHERE t.status = 'COORDINATOR_REVIEW';

INSERT INTO public.notifications (user_id, title, message, type, link, is_read, metadata, created_at)
SELECT p.id, 'Validation finale requise', format('« %s » a été validée par le chef de département.', t.title), 'VALIDATION_REQUEST',
       '/dashboard/tasks/' || t.id, false, jsonb_build_object('task_id', t.id), now() - interval '6 hours'
FROM public.tasks t CROSS JOIN public.profiles p
WHERE t.status = 'SUPER_ADMIN_APPROVAL' AND p.role IN ('SUPER_ADMIN', 'MANAGER') AND p.email LIKE '%@demo.uec.tn';

-- Deadline approaching / overdue / late decisions — produced by the real engine
SELECT public.run_deadline_scan(true) AS demo_notifications_created;

-- ----------------------------------------------------------------------------
-- Summary
-- ----------------------------------------------------------------------------
SELECT
  (SELECT count(*) FROM public.profiles WHERE email LIKE '%@demo.uec.tn') AS demo_users,
  (SELECT count(*) FROM public.tasks) AS tasks,
  (SELECT count(*) FROM public.meetings) AS meetings,
  (SELECT count(*) FROM public.meeting_decisions) AS decisions,
  (SELECT count(*) FROM public.evaluations) AS evaluations,
  (SELECT count(*) FROM public.notifications) AS notifications,
  (SELECT count(*) FROM public.activity_logs) AS activity_logs;
