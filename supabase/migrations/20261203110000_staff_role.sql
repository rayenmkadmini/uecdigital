-- ============================================================================
-- UEC Digital Manager — STAFF role
-- ----------------------------------------------------------------------------
-- STAFF = membre du staff UEC qui reçoit ses tâches directement de
-- l'administration (Super Admin / Manager général). Il n'appartient pas
-- forcément à un département.
--   * reçoit des tâches (task_assignees) et met à jour leur avancement
--     -> déjà couvert par les règles "collaborateur assigné"
--      (tasks_update + private.enforce_task_member_immutability)
--   * consulte son état d'évaluation
--     -> evaluations_select (user_id = auth.uid()) et
--        private.can_view_user_metrics (p_target = p_uid)
--   * est évalué par la direction -> private.can_evaluate (is_executive)
--
-- Requires: 20261202090000_digital_manager_platform.sql
-- Idempotent: safe to run more than once.
-- ============================================================================

-- 1. Allowed roles -----------------------------------------------------------
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_role_check
  CHECK (role IN ('SUPER_ADMIN', 'MANAGER', 'COORDINATOR', 'MEMBER', 'STAFF'));

-- 2. Smart assignment: staff members are candidates too ----------------------
-- Same scoring as before; executives also see staff members even when they
-- are outside the task's department and no skill matches.
CREATE OR REPLACE FUNCTION public.suggest_assignees(
  p_department_id uuid,
  p_required_skills text[] DEFAULT '{}',
  p_deadline timestamptz DEFAULT NULL,
  p_complexity integer DEFAULT 2,
  p_limit integer DEFAULT 5
)
RETURNS TABLE (
  user_id uuid,
  full_name text,
  avatar_url text,
  job_title text,
  department_name text,
  same_department boolean,
  matched_skills text[],
  load_ratio numeric,
  active_tasks integer,
  conflicts integer,
  score numeric,
  reasons text[]
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
WITH req AS (
  SELECT COALESCE(array_agg(DISTINCT lower(btrim(s))) FILTER (WHERE btrim(s) <> ''), '{}') AS skills
  FROM unnest(COALESCE(p_required_skills, '{}')) s
),
cand AS (
  SELECT p.id, p.full_name, p.avatar_url, p.job_title, p.skills, p.weekly_capacity_hours, p.role,
    EXISTS (SELECT 1 FROM public.department_members dm WHERE dm.user_id = p.id AND dm.department_id = p_department_id)
      OR EXISTS (SELECT 1 FROM public.departments dd WHERE dd.id = p_department_id AND dd.coordinator_id = p.id) AS same_dept,
    COALESCE(
      (SELECT d.name FROM public.department_members dm JOIN public.departments d ON d.id = dm.department_id
        WHERE dm.user_id = p.id ORDER BY dm.joined_at LIMIT 1),
      CASE WHEN p.role = 'STAFF' THEN 'Staff' END
    ) AS dept_name
  FROM public.profiles p
  WHERE p.is_active = true AND p.role IN ('MEMBER', 'COORDINATOR', 'STAFF')
),
enriched AS (
  SELECT c.*,
    ARRAY(SELECT DISTINCT r FROM unnest((SELECT skills FROM req)) r
          WHERE r = ANY (SELECT lower(btrim(x)) FROM unnest(c.skills) x)) AS matched,
    (SELECT COALESCE(sum(COALESCE(t.estimated_hours, t.complexity * 3.0) * (100 - t.progress) / 100.0), 0)
       FROM public.task_assignees ta JOIN public.tasks t ON t.id = ta.task_id
      WHERE ta.user_id = c.id AND t.status IN ('BACKLOG','TODO','IN_PROGRESS','REVISION_REQUIRED')
        AND (t.deadline IS NULL OR t.deadline < now() + interval '7 days')) / c.weekly_capacity_hours AS ratio,
    (SELECT count(*) FROM public.task_assignees ta JOIN public.tasks t ON t.id = ta.task_id
      WHERE ta.user_id = c.id AND t.status IN ('BACKLOG','TODO','IN_PROGRESS','REVISION_REQUIRED'))::int AS n_active,
    CASE WHEN p_deadline IS NULL THEN 0 ELSE (
      (SELECT count(*) FROM public.task_assignees ta JOIN public.tasks t ON t.id = ta.task_id
        WHERE ta.user_id = c.id AND t.status IN ('BACKLOG','TODO','IN_PROGRESS','REVISION_REQUIRED')
          AND t.deadline BETWEEN p_deadline - interval '1 day' AND p_deadline + interval '1 day')
      + (SELECT count(*) FROM public.meeting_attendees ma JOIN public.meetings m ON m.id = ma.meeting_id
        WHERE ma.user_id = c.id AND m.status = 'SCHEDULED' AND ma.status <> 'DECLINED'
          AND m.scheduled_at::date = p_deadline::date)
    ) END::int AS conflicts
  FROM cand c
),
scored AS (
  SELECT e.*,
    round(
      (CASE WHEN e.same_dept THEN 40 ELSE 0 END)
      + (CASE WHEN cardinality((SELECT skills FROM req)) = 0 THEN 15
              ELSE 35.0 * cardinality(e.matched) / cardinality((SELECT skills FROM req)) END)
      + GREATEST(0, 25 * (1 - LEAST(e.ratio, 1.2) / 1.2))
      - 5 * LEAST(e.conflicts, 3)
      - CASE WHEN COALESCE(p_complexity, 2) >= 4 AND e.ratio > 0.8 THEN 8 ELSE 0 END
    , 1) AS sc
  FROM enriched e
)
SELECT s.id, s.full_name, s.avatar_url, s.job_title, s.dept_name, s.same_dept, s.matched,
       round(s.ratio, 2), s.n_active, s.conflicts, s.sc,
       array_remove(ARRAY[
         CASE WHEN s.same_dept THEN 'Membre du département' END,
         CASE WHEN s.role = 'STAFF' THEN 'Staff — reçoit les tâches de l''administration' END,
         CASE WHEN cardinality(s.matched) > 0 THEN 'Compétences : ' || array_to_string(s.matched, ', ') END,
         CASE WHEN s.ratio < 0.3 THEN 'Disponible cette semaine'
              WHEN s.ratio < 0.8 THEN 'Charge équilibrée'
              WHEN s.ratio <= 1.1 THEN 'Charge élevée'
              ELSE 'Surchargé(e)' END,
         CASE WHEN s.conflicts > 0 THEN s.conflicts || ' conflit(s) autour de la deadline' END
       ], NULL)
FROM scored s
WHERE private.is_active_user(auth.uid())
  AND (private.is_executive(auth.uid()) OR p_department_id = ANY (private.coordinated_department_ids(auth.uid())))
  AND (
    s.same_dept
    OR cardinality(s.matched) > 0
    OR (s.role = 'STAFF' AND private.is_executive(auth.uid()))
  )
ORDER BY s.sc DESC, s.full_name
LIMIT LEAST(GREATEST(COALESCE(p_limit, 5), 1), 20);
$$;

-- 3. Evaluation notice now opens the personal "Mon évaluation" page ----------
CREATE OR REPLACE FUNCTION private.notify_evaluation()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  PERFORM private.notify(NEW.user_id, 'Nouvelle évaluation disponible',
    format('Évaluation %s du %s au %s%s',
      CASE NEW.period_type WHEN 'WEEKLY' THEN 'hebdomadaire' ELSE 'mensuelle' END,
      to_char(NEW.period_start, 'DD/MM'), to_char(NEW.period_end, 'DD/MM/YYYY'),
      CASE WHEN NEW.final_score IS NOT NULL THEN ' — score ' || round(NEW.final_score)::text || '/100' ELSE '' END),
    'EVALUATION', '/dashboard/evaluation',
    jsonb_build_object('evaluation_id', NEW.id));
  RETURN NEW;
END;
$$;
