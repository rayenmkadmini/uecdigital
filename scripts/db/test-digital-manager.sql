-- ============================================================================
-- DIGITAL MANAGER — DATABASE TEST SUITE (RLS, triggers, RPCs, per role)
-- Run on a database built by scripts/db/reset-local.sh (stub + migrations + seed)
--   psql -v ON_ERROR_STOP=1 -d uec_test -f scripts/db/test-digital-manager.sql
-- Every block raises (and stops the run) on the first failed assertion.
-- ============================================================================
\set QUIET on
\pset format unaligned
\pset tuples_only on

CREATE SCHEMA IF NOT EXISTS test;

-- Act as a given user for the rest of the current transaction
CREATE OR REPLACE FUNCTION test.login(p_email text)
RETURNS uuid
LANGUAGE plpgsql
AS $$
DECLARE
  v_id uuid;
BEGIN
  RESET ROLE;
  SELECT id INTO v_id FROM public.profiles WHERE email = p_email;
  IF v_id IS NULL THEN RAISE EXCEPTION 'unknown demo user %', p_email; END IF;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_id, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION test.anon()
RETURNS void
LANGUAGE plpgsql
AS $$
BEGIN
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  SET LOCAL ROLE anon;
END;
$$;

GRANT USAGE ON SCHEMA test TO authenticated, anon;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA test TO authenticated, anon;

CREATE TABLE IF NOT EXISTS test.results (name text PRIMARY KEY, ok boolean, detail text);
GRANT ALL ON test.results TO authenticated, anon;
TRUNCATE test.results;

-- ---------------------------------------------------------------- 1 --------
DO $$
DECLARE n_all int; n int; v uuid;
BEGIN
  SELECT count(*) INTO n_all FROM public.tasks;

  PERFORM test.login('superadmin@demo.uec.tn');
  SELECT count(*) INTO n FROM public.tasks;
  ASSERT n = n_all, format('super admin sees all tasks (%s/%s)', n, n_all);

  PERFORM test.login('manager@demo.uec.tn');
  SELECT count(*) INTO n FROM public.tasks;
  ASSERT n = n_all, format('manager sees all tasks (%s/%s)', n, n_all);

  PERFORM test.login('redaction.chef@demo.uec.tn');
  SELECT count(*) INTO n FROM public.tasks t JOIN public.departments d ON d.id = t.department_id WHERE d.code <> 'REDACTION';
  ASSERT n = 0, 'head of Rédaction must not see other departments tasks';
  SELECT count(*) INTO n FROM public.tasks;
  ASSERT n > 10, 'head of Rédaction sees the Rédaction backlog';

  v := test.login('yassine.hamdi@demo.uec.tn');
  SELECT count(*) INTO n FROM public.tasks t
  WHERE NOT EXISTS (SELECT 1 FROM public.task_assignees ta WHERE ta.task_id = t.id AND ta.user_id = v);
  ASSERT n = 0, 'collaborator only sees his own tasks';
  SELECT count(*) INTO n FROM public.tasks;
  ASSERT n > 0, 'collaborator sees his tasks';
  RESET ROLE;
  INSERT INTO test.results VALUES ('1. task visibility per role', true, NULL);
END $$;

-- ---------------------------------------------------------------- 2 --------
DO $$
DECLARE v uuid; t uuid; other uuid; ok boolean;
BEGIN
  v := test.login('yassine.hamdi@demo.uec.tn');
  SELECT ta.task_id INTO t FROM public.task_assignees ta JOIN public.tasks x ON x.id = ta.task_id
  WHERE ta.user_id = v AND x.status IN ('TODO', 'IN_PROGRESS') LIMIT 1;
  ASSERT t IS NOT NULL, 'Yassine has an open task';

  UPDATE public.tasks SET status = 'IN_PROGRESS', progress = 35 WHERE id = t;
  ASSERT (SELECT progress FROM public.tasks WHERE id = t) = 35, 'assignee can move & report progress';

  ok := false;
  BEGIN UPDATE public.tasks SET title = 'hacked' WHERE id = t;
  EXCEPTION WHEN others THEN ok := true; END;
  ASSERT ok, 'assignee cannot change the task definition';

  ok := false;
  BEGIN UPDATE public.tasks SET status = 'APPROVED' WHERE id = t;
  EXCEPTION WHEN others THEN ok := true; END;
  ASSERT ok, 'assignee cannot approve his own task';

  ok := false;
  BEGIN UPDATE public.tasks SET completed_at = now() - interval '30 days' WHERE id = t;
    ok := (SELECT completed_at FROM public.tasks WHERE id = t) IS NULL;
  EXCEPTION WHEN others THEN ok := true; END;
  ASSERT ok, 'completion timestamp cannot be forged';

  -- FIX check: cannot submit a deliverable on someone else''s task
  RESET ROLE;
  SELECT x.id INTO other FROM public.tasks x
  WHERE NOT EXISTS (SELECT 1 FROM public.task_assignees ta WHERE ta.task_id = x.id AND ta.user_id = v) LIMIT 1;
  PERFORM test.login('yassine.hamdi@demo.uec.tn');
  ok := false;
  BEGIN
    INSERT INTO public.task_submissions (task_id, submitted_by, version, title, description)
    VALUES (other, v, 99, 'x', 'y');
  EXCEPTION WHEN others THEN ok := true; END;
  ASSERT ok, 'submission on a non-assigned task is refused (submissions_insert fix)';

  ok := false;
  BEGIN
    INSERT INTO public.tasks (department_id, title, created_by)
    SELECT department_id, 'Nope', v FROM public.tasks WHERE id = t;
  EXCEPTION WHEN others THEN ok := true; END;
  ASSERT ok, 'collaborator cannot create tasks';
  RESET ROLE;
  INSERT INTO test.results VALUES ('2. collaborator column-level governance', true, NULL);
END $$;

-- ---------------------------------------------------------------- 3 --------
DO $$
DECLARE head uuid; t uuid; n_before int; n_after int; ok boolean; assignee uuid;
BEGIN
  head := test.login('design.chef@demo.uec.tn');
  INSERT INTO public.tasks (department_id, title, description, priority, status, deadline, created_by, coordinator_id,
                            complexity, estimated_hours, required_skills)
  SELECT id, 'Test — visuel de test', 'créé par la suite de tests', 'HIGH', 'TODO', now() + interval '3 days', head, head,
         3, 6, '{photoshop}'
  FROM public.departments WHERE code = 'DESIGN_STUDIO'
  RETURNING id INTO t;

  RESET ROLE;
  SELECT id INTO assignee FROM public.profiles WHERE email = 'nour.saidi@demo.uec.tn';
  SELECT count(*) INTO n_before FROM public.notifications WHERE user_id = assignee;

  PERFORM test.login('design.chef@demo.uec.tn');
  INSERT INTO public.task_assignees (task_id, user_id) VALUES (t, assignee);
  RESET ROLE;
  SELECT count(*) INTO n_after FROM public.notifications WHERE user_id = assignee AND type = 'TASK_ASSIGNED';
  ASSERT n_after >= 1, 'assignment creates a TASK_ASSIGNED notification';
  ASSERT EXISTS (SELECT 1 FROM public.activity_logs WHERE entity_id = t::text AND action = 'TASK_CREATED' AND actor_id = head),
    'task creation is journaled with the real actor';

  -- Modification notifies the assignee
  PERFORM test.login('design.chef@demo.uec.tn');
  UPDATE public.tasks SET deadline = now() + interval '5 days' WHERE id = t;
  RESET ROLE;
  ASSERT EXISTS (SELECT 1 FROM public.notifications WHERE user_id = assignee AND type = 'TASK_UPDATED'),
    'deadline change notifies the assignee';

  -- Comment with @mention
  PERFORM test.login('design.chef@demo.uec.tn');
  INSERT INTO public.task_comments (task_id, user_id, content, mentions) VALUES (t, head, '@Nour Saidi go !', ARRAY[assignee]);
  RESET ROLE;
  ASSERT EXISTS (SELECT 1 FROM public.notifications WHERE user_id = assignee AND type = 'MENTION'), 'mention notification';

  -- Assignee submits, head forwards, head cannot approve, manager approves
  PERFORM test.login('nour.saidi@demo.uec.tn');
  UPDATE public.tasks SET status = 'IN_PROGRESS' WHERE id = t;
  INSERT INTO public.task_submissions (task_id, submitted_by, version, title, description)
  VALUES (t, assignee, 1, 'Livrable test', 'ok');
  UPDATE public.tasks SET status = 'COORDINATOR_REVIEW' WHERE id = t;
  RESET ROLE;
  ASSERT EXISTS (SELECT 1 FROM public.notifications WHERE user_id = head AND type = 'VALIDATION_REQUEST'
                 AND metadata ->> 'task_id' = t::text), 'head is asked to validate';

  PERFORM test.login('design.chef@demo.uec.tn');
  ok := false;
  BEGIN UPDATE public.tasks SET status = 'APPROVED' WHERE id = t;
  EXCEPTION WHEN others THEN ok := true; END;
  ASSERT ok, 'department head cannot give final approval';
  UPDATE public.task_submissions SET status = 'PENDING_SUPER_ADMIN', coordinator_id = head WHERE task_id = t;
  UPDATE public.tasks SET status = 'SUPER_ADMIN_APPROVAL' WHERE id = t;

  PERFORM test.login('manager@demo.uec.tn');
  UPDATE public.task_submissions SET status = 'APPROVED' WHERE task_id = t;
  UPDATE public.tasks SET status = 'APPROVED' WHERE id = t;
  RESET ROLE;
  ASSERT (SELECT completed_at IS NOT NULL AND progress = 100 FROM public.tasks WHERE id = t), 'completion stamped server-side';
  ASSERT (SELECT is_locked FROM public.task_submissions WHERE task_id = t), 'approved submission is locked';
  ASSERT EXISTS (SELECT 1 FROM public.notifications WHERE user_id = assignee AND type = 'TASK_VALIDATED'),
    'assignee notified of validation';
  ASSERT EXISTS (SELECT 1 FROM public.activity_logs WHERE entity_id = t::text AND action = 'TASK_VALIDATED'),
    'validation journaled';
  INSERT INTO test.results VALUES ('3. workflow, notifications, journal', true, NULL);
END $$;

-- ---------------------------------------------------------------- 4 --------
DO $$
DECLARE n int; m uuid; ok boolean; v uuid; target uuid; other_dept_member uuid;
BEGIN
  PERFORM test.login('hamza.khelifi@demo.uec.tn');
  SELECT count(*) INTO n FROM public.meetings mt JOIN public.departments d ON d.id = mt.department_id
  WHERE d.code = 'REDACTION';
  ASSERT n = 0, 'Design member cannot see Rédaction meetings';
  SELECT count(*) INTO n FROM public.meeting_attendees;
  ASSERT n > 0, 'attendees readable for visible meetings (policy added)';
  SELECT count(*) INTO n FROM public.meeting_decisions;
  ASSERT n > 0, 'decisions readable';

  -- RSVP on own invitation
  SELECT ma.meeting_id INTO m FROM public.meeting_attendees ma JOIN public.meetings mt ON mt.id = ma.meeting_id
  WHERE ma.user_id = auth.uid() AND mt.status = 'SCHEDULED' LIMIT 1;
  UPDATE public.meeting_attendees SET status = 'TENTATIVE' WHERE meeting_id = m AND user_id = auth.uid();
  ASSERT (SELECT status FROM public.meeting_attendees WHERE meeting_id = m AND user_id = auth.uid()) = 'TENTATIVE', 'RSVP tentative';
  ok := false;
  BEGIN UPDATE public.meeting_attendees SET status = 'ATTENDED' WHERE meeting_id = m AND user_id = auth.uid();
    ok := (SELECT status FROM public.meeting_attendees WHERE meeting_id = m AND user_id = auth.uid()) <> 'ATTENDED';
  EXCEPTION WHEN others THEN ok := true; END;
  ASSERT ok, 'a collaborator cannot mark himself as ATTENDED';

  -- Evaluations
  v := test.login('media.chef@demo.uec.tn');
  RESET ROLE;
  SELECT id INTO target FROM public.profiles WHERE email = 'lina.mejri@demo.uec.tn';
  SELECT id INTO other_dept_member FROM public.profiles WHERE email = 'salma.bouzid@demo.uec.tn';
  PERFORM test.login('media.chef@demo.uec.tn');
  INSERT INTO public.evaluations (user_id, evaluator_id, period_type, period_start, period_end, quality_score)
  VALUES (target, v, 'WEEKLY', current_date - 6, current_date, 4);
  ok := false;
  BEGIN
    INSERT INTO public.evaluations (user_id, evaluator_id, period_type, period_start, period_end, quality_score)
    VALUES (other_dept_member, v, 'WEEKLY', current_date - 6, current_date, 2);
  EXCEPTION WHEN others THEN ok := true; END;
  ASSERT ok, 'a head cannot evaluate another department';
  ok := false;
  BEGIN
    INSERT INTO public.evaluations (user_id, evaluator_id, period_type, period_start, period_end, quality_score)
    VALUES (v, v, 'WEEKLY', current_date - 6, current_date, 5);
  EXCEPTION WHEN others THEN ok := true; END;
  ASSERT ok, 'self evaluation is refused';

  PERFORM test.login('salma.bouzid@demo.uec.tn');
  SELECT count(*) INTO n FROM public.evaluations WHERE user_id <> auth.uid();
  ASSERT n = 0, 'a collaborator only reads his own evaluations';
  RESET ROLE;
  INSERT INTO test.results VALUES ('4. meetings, RSVP, evaluations', true, NULL);
END $$;

-- ---------------------------------------------------------------- 5 --------
DO $$
DECLARE owner uuid; doc_team uuid; doc_private uuid; n int; tok text; ok boolean; colleague uuid;
BEGIN
  owner := test.login('lina.mejri@demo.uec.tn');
  INSERT INTO public.documents (title, file_name, mime_type, file_size, storage_path, visibility, upload_status, created_by)
  VALUES ('Photos du derby', 'derby.zip', 'application/zip', 1024, 'pending', 'TEAM', 'READY', owner)
  RETURNING id INTO doc_team;
  UPDATE public.documents SET storage_path = doc_team || '/v1-derby.zip' WHERE id = doc_team;
  INSERT INTO public.documents (title, file_name, mime_type, file_size, storage_path, visibility, upload_status, created_by)
  VALUES ('Brouillon confidentiel', 'brouillon.pdf', 'application/pdf', 10, 'tmp', 'RESTRICTED', 'READY', owner)
  RETURNING id INTO doc_private;
  UPDATE public.documents SET storage_path = doc_private || '/v1-brouillon.pdf' WHERE id = doc_private;

  -- storage object insert allowed for the owner (path = <doc id>/...)
  INSERT INTO storage.objects (bucket_id, name, owner) VALUES ('documents', doc_team || '/v1-derby.zip', owner);
  INSERT INTO storage.objects (bucket_id, name, owner) VALUES ('documents', doc_private || '/v1-brouillon.pdf', owner);
  ok := false;
  BEGIN INSERT INTO storage.objects (bucket_id, name, owner) VALUES ('documents', gen_random_uuid() || '/x.pdf', owner);
  EXCEPTION WHEN others THEN ok := true; END;
  ASSERT ok, 'cannot upload outside a document you can edit';

  colleague := test.login('omar.chaabane@demo.uec.tn');
  SELECT count(*) INTO n FROM public.documents WHERE id IN (doc_team, doc_private);
  ASSERT n = 1, format('team doc visible, restricted doc hidden (%s)', n);
  SELECT count(*) INTO n FROM storage.objects WHERE name LIKE doc_private || '/%';
  ASSERT n = 0, 'restricted object not readable in storage';

  PERFORM test.login('lina.mejri@demo.uec.tn');
  INSERT INTO public.document_permissions (document_id, user_id, permission, granted_by)
  VALUES (doc_private, colleague, 'VIEW', owner);
  INSERT INTO public.document_share_links (document_id, created_by, expires_at, max_downloads)
  VALUES (doc_team, owner, now() + interval '1 day', 2) RETURNING token INTO tok;

  PERFORM test.login('omar.chaabane@demo.uec.tn');
  SELECT count(*) INTO n FROM public.documents WHERE id = doc_private;
  ASSERT n = 1, 'explicit permission grants access';
  ok := false;
  BEGIN UPDATE public.documents SET title = 'x' WHERE id = doc_private;
    ok := (SELECT title FROM public.documents WHERE id = doc_private) <> 'x';
  EXCEPTION WHEN others THEN ok := true; END;
  ASSERT ok, 'VIEW permission does not allow edits';

  RESET ROLE;
  ASSERT EXISTS (SELECT 1 FROM public.notifications WHERE user_id = colleague AND type = 'DOCUMENT'), 'share notification';

  -- Anonymous share link
  PERFORM test.anon();
  SELECT count(*) INTO n FROM public.open_share_link(tok, true);
  ASSERT n = 1, 'valid share link resolves for anon';
  SELECT count(*) INTO n FROM storage.objects WHERE bucket_id = 'documents' AND name = doc_team || '/v1-derby.zip';
  ASSERT n = 1, 'anon can read the shared object';
  SELECT count(*) INTO n FROM storage.objects WHERE bucket_id = 'documents' AND name = doc_private || '/v1-brouillon.pdf';
  ASSERT n = 0, 'anon cannot read non-shared objects';
  SELECT count(*) INTO n FROM public.open_share_link(tok, true);
  ASSERT n = 1, 'second download allowed';
  SELECT count(*) INTO n FROM public.open_share_link(tok, true);
  ASSERT n = 0, 'download quota enforced';
  SELECT count(*) INTO n FROM public.open_share_link('0000000000000000000000000000000000000000', false);
  ASSERT n = 0, 'unknown token refused';
  SELECT count(*) INTO n FROM public.documents;
  ASSERT n = 0, 'anon cannot list documents';
  RESET ROLE;
  INSERT INTO test.results VALUES ('5. documents, permissions, share links, storage', true, NULL);
END $$;

-- ---------------------------------------------------------------- 6 --------
DO $$
DECLARE n int; n_members int; r record; sc numeric; ok boolean;
BEGIN
  PERFORM test.login('manager@demo.uec.tn');
  SELECT count(*) INTO n FROM public.get_team_performance(current_date - 30, current_date);
  RESET ROLE;
  SELECT count(*) INTO n_members FROM public.profiles WHERE is_active AND role IN ('MEMBER', 'COORDINATOR', 'STAFF');
  ASSERT n = n_members, format('manager sees every collaborator performance (%s/%s)', n, n_members);

  PERFORM test.login('manager@demo.uec.tn');
  SELECT count(*) INTO n FROM public.get_team_performance(current_date - 70, current_date) WHERE score IS NOT NULL;
  ASSERT n >= 9, format('scores computed (%s)', n);
  SELECT max(score), min(score) INTO r FROM public.get_team_performance(current_date - 70, current_date);
  ASSERT r.max <= 100 AND r.min >= 0, 'scores bounded 0..100';

  PERFORM test.login('design.chef@demo.uec.tn');
  SELECT count(*) INTO n FROM public.get_team_performance(current_date - 30, current_date) p
  WHERE p.department_name <> 'Design' AND p.user_id <> auth.uid();
  ASSERT n = 0, 'a head only sees his department';

  PERFORM test.login('salma.bouzid@demo.uec.tn');
  SELECT count(*) INTO n FROM public.get_team_performance(current_date - 30, current_date);
  ASSERT n = 1, 'a collaborator only sees himself';
  SELECT count(*) INTO n FROM public.get_workload();
  ASSERT n = 1, 'workload: collaborator only sees himself';
  SELECT count(*) INTO n FROM public.suggest_assignees((SELECT id FROM public.departments WHERE code = 'REDACTION'), '{rédaction}');
  ASSERT n = 0, 'collaborators get no assignment suggestions';

  PERFORM test.login('design.chef@demo.uec.tn');
  SELECT load_level INTO r FROM public.get_workload() WHERE full_name = 'Hamza Khelifi';
  ASSERT r.load_level IN ('HIGH', 'OVERLOADED'), format('Hamza detected as overloaded (%s)', r.load_level);
  SELECT count(*) INTO n FROM public.suggest_assignees((SELECT id FROM public.departments WHERE code = 'DESIGN_STUDIO'),
         '{figma,ui}', now() + interval '3 days', 4);
  ASSERT n >= 2, 'suggestions returned for the head';
  SELECT full_name INTO r FROM public.suggest_assignees((SELECT id FROM public.departments WHERE code = 'DESIGN_STUDIO'),
         '{figma,ui}', now() + interval '3 days', 4) LIMIT 1;
  ASSERT r.full_name = 'Nour Saidi', format('best match for figma/ui is Nour (got %s)', r.full_name);
  SELECT count(*) INTO n FROM public.suggest_assignees((SELECT id FROM public.departments WHERE code = 'MEDIA'), '{vidéo}');
  ASSERT n = 0, 'a head cannot query suggestions for another department';

  SELECT count(*) INTO n FROM public.get_department_overview();
  ASSERT n = 1, 'head sees his department overview';
  PERFORM test.login('superadmin@demo.uec.tn');
  SELECT count(*) INTO n FROM public.get_department_overview();
  ASSERT n = 4, format('executive sees 4 departments (%s)', n);
  SELECT count(*) INTO n FROM public.get_at_risk_tasks();
  ASSERT n >= 6, format('at-risk tasks detected (%s)', n);
  SELECT count(*) INTO n FROM public.get_performance_trend(8);
  ASSERT n = 8, 'trend returns 8 weeks';
  SELECT sum(completed) INTO n FROM public.get_performance_trend(10);
  ASSERT n > 10, format('trend has completions (%s)', n);
  SELECT count(*) INTO n FROM public.global_search('derby');
  ASSERT n >= 2, format('global search finds tasks/meetings (%s)', n);

  PERFORM test.login('yassine.hamdi@demo.uec.tn');
  SELECT count(*) INTO n FROM public.global_search('affiche');
  ASSERT n = 0, 'search respects RLS (no Design tasks for Rédaction member)';
  SELECT count(*) INTO n FROM public.get_meeting_conflicts(ARRAY[auth.uid()], now(), 60);
  ASSERT n = 0, 'collaborators cannot probe planning conflicts';

  PERFORM test.login('media.chef@demo.uec.tn');
  SELECT count(*) INTO n FROM public.get_meeting_conflicts(
    (SELECT array_agg(user_id) FROM public.meeting_attendees WHERE meeting_id = 'c0000000-0000-4000-8000-000000000002'),
    (SELECT scheduled_at + interval '30 minutes' FROM public.meetings WHERE id = 'c0000000-0000-4000-8000-000000000002'), 60);
  ASSERT n >= 10, format('conflicts detected with the general assembly (%s)', n);
  RESET ROLE;
  INSERT INTO test.results VALUES ('6. analytics & smart assistant RPCs', true, NULL);
END $$;

-- ---------------------------------------------------------------- 7 --------
DO $$
DECLARE n int; n2 int; ok boolean;
BEGIN
  PERFORM test.login('yassine.hamdi@demo.uec.tn');
  SELECT count(*) INTO n FROM public.activity_logs
  WHERE actor_id <> auth.uid() AND entity_type <> 'task';
  ASSERT n = 0, 'collaborator: no foreign non-task logs';
  ok := false;
  BEGIN DELETE FROM public.activity_logs; GET DIAGNOSTICS n = ROW_COUNT; ok := n = 0;
  EXCEPTION WHEN others THEN ok := true; END;
  ASSERT ok, 'activity log is append-only';

  PERFORM test.login('manager@demo.uec.tn');
  SELECT count(*) INTO n FROM public.activity_logs;
  RESET ROLE;
  SELECT count(*) INTO n2 FROM public.activity_logs;
  ASSERT n = n2, 'manager reads the full journal';

  -- notifications: insert restrictions
  PERFORM test.login('yassine.hamdi@demo.uec.tn');
  ok := false;
  BEGIN
    INSERT INTO public.notifications (user_id, title, message, type)
    SELECT id, 'spam', 'spam', 'X' FROM public.profiles WHERE email = 'salma.bouzid@demo.uec.tn';
  EXCEPTION WHEN others THEN ok := true; END;
  ASSERT ok, 'collaborator cannot notify another collaborator';
  INSERT INTO public.notifications (user_id, title, message, type)
  SELECT id, 'Demande', 'demande de matériel', 'REQUEST' FROM public.profiles WHERE email = 'redaction.chef@demo.uec.tn';

  -- deadline scan is idempotent
  RESET ROLE;
  PERFORM public.run_deadline_scan(true);
  SELECT public.run_deadline_scan(true) INTO n;
  ASSERT n = 0, format('deadline scan deduplicates (%s new)', n);
  INSERT INTO test.results VALUES ('7. journal & notification hardening', true, NULL);
END $$;

-- ---------------------------------------------------------------- 8 --------
DO $$
DECLARE ok boolean; v uuid;
BEGIN
  v := test.login('yassine.hamdi@demo.uec.tn');
  ok := false;
  BEGIN UPDATE public.profiles SET role = 'SUPER_ADMIN' WHERE id = v;
  EXCEPTION WHEN others THEN ok := true; END;
  ASSERT ok, 'no self role escalation';
  ok := false;
  BEGIN UPDATE public.profiles SET weekly_capacity_hours = 80 WHERE id = v;
  EXCEPTION WHEN others THEN ok := true; END;
  ASSERT ok, 'capacity is set by leadership';
  UPDATE public.profiles SET job_title = 'Rédacteur web senior', skills = '{rédaction,seo,podcast}' WHERE id = v;

  PERFORM test.login('manager@demo.uec.tn');
  ok := false;
  BEGIN UPDATE public.profiles SET role = 'MANAGER' WHERE id = v;
    ok := (SELECT role FROM public.profiles WHERE id = v) = 'MEMBER';
  EXCEPTION WHEN others THEN ok := true; END;
  ASSERT ok, 'only the Super Admin changes roles';
  UPDATE public.profiles SET weekly_capacity_hours = 28 WHERE id = v;
  ASSERT (SELECT weekly_capacity_hours FROM public.profiles WHERE id = v) = 28, 'manager sets capacity';

  PERFORM test.login('superadmin@demo.uec.tn');
  UPDATE public.profiles SET role = 'COORDINATOR' WHERE id = v;
  UPDATE public.profiles SET role = 'MEMBER' WHERE id = v;
  ASSERT (SELECT role FROM public.profiles WHERE id = v) = 'MEMBER', 'super admin manages roles';
  RESET ROLE;
  INSERT INTO test.results VALUES ('8. profile governance', true, NULL);
END $$;

-- ---------------------------------------------------------------- 9 --------
-- STAFF: receives tasks from the administration, updates progress, sees own evaluation
DO $$
DECLARE ok boolean; v uuid; n int; t uuid; other uuid;
BEGIN
  v := test.login('staff@demo.uec.tn');
  SELECT count(*) INTO n FROM public.tasks;
  ASSERT n = 6, format('staff sees only his 6 tasks (got %s)', n);
  ASSERT NOT EXISTS (SELECT 1 FROM public.tasks t WHERE NOT EXISTS (
    SELECT 1 FROM public.task_assignees ta WHERE ta.task_id = t.id AND ta.user_id = v)), 'staff only sees assigned tasks';

  SELECT id INTO t FROM public.tasks WHERE status = 'IN_PROGRESS' ORDER BY progress LIMIT 1;
  UPDATE public.tasks SET progress = 60 WHERE id = t;
  ASSERT (SELECT progress FROM public.tasks WHERE id = t) = 60, 'staff updates progress';
  ok := false;
  BEGIN UPDATE public.tasks SET title = 'Hack' WHERE id = t;
  EXCEPTION WHEN others THEN ok := true; END;
  ASSERT ok, 'staff cannot redefine a task';
  ok := false;
  BEGIN UPDATE public.tasks SET status = 'APPROVED' WHERE id = t;
  EXCEPTION WHEN others THEN ok := true; END;
  ASSERT ok, 'staff cannot approve his own task';

  SELECT count(*) INTO n FROM public.evaluations;
  ASSERT n >= 1 AND NOT EXISTS (SELECT 1 FROM public.evaluations WHERE user_id <> v), 'staff sees only his evaluations';
  SELECT count(*) INTO n FROM public.get_team_performance((date_trunc('month', now()) - interval '1 month')::date, current_date);
  ASSERT n = 1, format('staff metrics limited to himself (got %s)', n);

  SELECT id INTO other FROM public.profiles WHERE email = 'yassine.hamdi@demo.uec.tn';
  ok := false;
  BEGIN
    INSERT INTO public.evaluations (user_id, evaluator_id, period_type, period_start, period_end, quality_score)
    VALUES (other, v, 'WEEKLY', current_date - 7, current_date - 1, 5);
  EXCEPTION WHEN others THEN ok := true; END;
  ASSERT ok, 'staff cannot evaluate others';

  other := test.login('manager@demo.uec.tn');
  INSERT INTO public.evaluations (user_id, evaluator_id, period_type, period_start, period_end, quality_score)
  VALUES (v, other, 'WEEKLY', current_date - 7, current_date - 1, 4);
  ASSERT EXISTS (SELECT 1 FROM public.evaluations WHERE user_id = v AND period_type = 'WEEKLY'), 'manager evaluates staff';
  ASSERT EXISTS (
    SELECT 1 FROM public.suggest_assignees((SELECT id FROM public.departments WHERE code = 'MEDIA'), '{}', NULL, 2, 20)
    WHERE user_id = v
  ), 'executives get staff in smart assignment';

  PERFORM test.login('superadmin@demo.uec.tn');
  UPDATE public.profiles SET role = 'MEMBER' WHERE id = v;
  UPDATE public.profiles SET role = 'STAFF' WHERE id = v;
  ASSERT (SELECT role FROM public.profiles WHERE id = v) = 'STAFF', 'super admin assigns the STAFF role';
  ok := false;
  BEGIN UPDATE public.profiles SET role = 'INTERN' WHERE id = v;
  EXCEPTION WHEN others THEN ok := true; END;
  ASSERT ok, 'unknown roles are rejected';
  RESET ROLE;
  INSERT INTO test.results VALUES ('9. staff role', true, NULL);
END $$;

\pset tuples_only off
SELECT name AS "test", CASE WHEN ok THEN 'PASS' ELSE 'FAIL' END AS result FROM test.results ORDER BY name;
DROP SCHEMA test CASCADE;
