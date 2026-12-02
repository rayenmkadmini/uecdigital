-- ============================================================================
-- UEC ESPACE DIGITAL — "DIGITAL MANAGER" PLATFORM EXTENSION
-- ----------------------------------------------------------------------------
-- Brings the platform to the full Digital Manager specification:
--   * 4-level role model (SUPER_ADMIN, MANAGER, COORDINATOR, MEMBER)
--   * richer profiles (fonction, compétences, capacité hebdomadaire)
--   * tasks: complexity, effort, progress, required skills, completion time
--   * meetings: objectives, decisions with owners, generated tasks
--   * weekly / monthly evaluations
--   * document management (folders, versions, permissions, secure links)
--   * Google Drive connections (encrypted tokens)
--   * DB-driven notifications & tamper-proof activity log
--   * analytics / smart-assistant RPCs (performance, workload, risks,
--     assignment suggestions, conflicts, global search)
--   * fixes for RLS sub-query qualification bugs and missing policies
--
-- Idempotent: safe to re-run. Requires the core schema migration.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 0. GENERIC HELPERS
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.try_uuid(p_value text)
RETURNS uuid
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
BEGIN
  RETURN p_value::uuid;
EXCEPTION WHEN others THEN
  RETURN NULL;
END;
$$;

-- ----------------------------------------------------------------------------
-- 1. PROFILES: MANAGER ROLE + PROFESSIONAL FIELDS
-- ----------------------------------------------------------------------------
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_role_check
  CHECK (role IN ('SUPER_ADMIN', 'MANAGER', 'COORDINATOR', 'MEMBER'));

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS job_title text,
  ADD COLUMN IF NOT EXISTS skills text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS weekly_capacity_hours integer NOT NULL DEFAULT 35;

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_capacity_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_capacity_check CHECK (weekly_capacity_hours BETWEEN 1 AND 80);

-- ----------------------------------------------------------------------------
-- 2. SECURITY HELPERS (private schema, SECURITY DEFINER, empty search_path)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.is_active_user(p_uid uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_uid AND is_active = true);
$$;

-- Executive = Super Admin or General Manager (global supervision)
CREATE OR REPLACE FUNCTION private.is_executive(p_uid uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = p_uid AND role IN ('SUPER_ADMIN', 'MANAGER') AND is_active = true
  );
$$;

-- Department head of p_dept_id, or executive (global supervision)
CREATE OR REPLACE FUNCTION private.is_coordinator_of(p_dept_id uuid, p_uid uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.departments d
    JOIN public.profiles p ON p.id = d.coordinator_id AND p.is_active = true
    WHERE d.id = p_dept_id AND d.coordinator_id = p_uid AND d.is_active = true
  ) OR private.is_executive(p_uid);
$$;

CREATE OR REPLACE FUNCTION private.is_member_of_department(p_dept_id uuid, p_uid uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.department_members
    WHERE department_id = p_dept_id AND user_id = p_uid
  ) OR EXISTS (
    SELECT 1 FROM public.departments WHERE id = p_dept_id AND coordinator_id = p_uid
  ) OR private.is_executive(p_uid);
$$;

-- Departments the user coordinates (no executive shortcut)
CREATE OR REPLACE FUNCTION private.coordinated_department_ids(p_uid uuid DEFAULT auth.uid())
RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT COALESCE(array_agg(id), '{}')
  FROM public.departments
  WHERE coordinator_id = p_uid AND is_active = true;
$$;

-- Departments the user belongs to (membership or head)
CREATE OR REPLACE FUNCTION private.user_department_ids(p_uid uuid DEFAULT auth.uid())
RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT COALESCE(array_agg(DISTINCT dept_id), '{}') FROM (
    SELECT department_id AS dept_id FROM public.department_members WHERE user_id = p_uid
    UNION
    SELECT id FROM public.departments WHERE coordinator_id = p_uid
  ) s;
$$;

CREATE OR REPLACE FUNCTION private.is_task_assignee(p_task_id uuid, p_uid uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM public.task_assignees WHERE task_id = p_task_id AND user_id = p_uid);
$$;

CREATE OR REPLACE FUNCTION private.can_view_task(p_task_id uuid, p_uid uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.tasks t
    WHERE t.id = p_task_id
      AND (
        private.is_coordinator_of(t.department_id, p_uid)
        OR t.created_by = p_uid
        OR EXISTS (SELECT 1 FROM public.task_assignees ta WHERE ta.task_id = t.id AND ta.user_id = p_uid)
      )
  );
$$;

CREATE OR REPLACE FUNCTION private.is_meeting_attendee(p_meeting_id uuid, p_uid uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM public.meeting_attendees WHERE meeting_id = p_meeting_id AND user_id = p_uid);
$$;

CREATE OR REPLACE FUNCTION private.can_view_meeting(p_meeting_id uuid, p_uid uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.meetings m
    WHERE m.id = p_meeting_id
      AND (
        private.is_executive(p_uid)
        OR m.created_by = p_uid
        OR (m.department_id IS NOT NULL AND private.is_member_of_department(m.department_id, p_uid))
        OR EXISTS (SELECT 1 FROM public.meeting_attendees ma WHERE ma.meeting_id = m.id AND ma.user_id = p_uid)
      )
  );
$$;

CREATE OR REPLACE FUNCTION private.can_manage_meeting(p_meeting_id uuid, p_uid uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.meetings m
    WHERE m.id = p_meeting_id
      AND (
        private.is_executive(p_uid)
        OR (m.department_id IS NOT NULL AND private.is_coordinator_of(m.department_id, p_uid))
      )
  );
$$;

CREATE OR REPLACE FUNCTION private.has_task_in_project(p_project_id uuid, p_uid uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.tasks t
    JOIN public.task_assignees ta ON ta.task_id = t.id
    WHERE t.project_id = p_project_id AND ta.user_id = p_uid
  );
$$;

CREATE OR REPLACE FUNCTION private.is_project_member(p_project_id uuid, p_uid uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM public.project_members WHERE project_id = p_project_id AND user_id = p_uid);
$$;

CREATE OR REPLACE FUNCTION private.can_manage_project(p_project_id uuid, p_uid uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.projects p
    WHERE p.id = p_project_id AND private.is_coordinator_of(p.department_id, p_uid)
  );
$$;

-- Can p_uid see the performance / workload of p_target ?
CREATE OR REPLACE FUNCTION private.can_view_user_metrics(p_target uuid, p_uid uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT p_target = p_uid
    OR private.is_executive(p_uid)
    OR EXISTS (
      SELECT 1 FROM public.department_members dm
      JOIN public.departments d ON d.id = dm.department_id
      WHERE dm.user_id = p_target AND d.coordinator_id = p_uid AND d.is_active = true
    );
$$;

-- Can p_uid evaluate p_target ? (never oneself)
CREATE OR REPLACE FUNCTION private.can_evaluate(p_target uuid, p_uid uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT p_target <> p_uid AND private.is_active_user(p_uid) AND (
    private.is_executive(p_uid)
    OR EXISTS (
      SELECT 1 FROM public.department_members dm
      JOIN public.departments d ON d.id = dm.department_id
      WHERE dm.user_id = p_target AND d.coordinator_id = p_uid AND d.is_active = true
    )
  );
$$;

-- ----------------------------------------------------------------------------
-- 3. ROLE ESCALATION GUARD (unchanged semantics: only Super Admin edits roles)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.prevent_role_escalation()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF (OLD.role IS DISTINCT FROM NEW.role OR OLD.is_active IS DISTINCT FROM NEW.is_active) THEN
    IF auth.uid() IS NOT NULL AND NOT private.is_super_admin(auth.uid()) THEN
      RAISE EXCEPTION 'SECURITY_VIOLATION: Seul le Super Admin peut modifier le rôle ou le statut d''un utilisateur.';
    END IF;
  END IF;
  -- Capacity is set by leadership, not by the collaborator himself
  IF OLD.weekly_capacity_hours IS DISTINCT FROM NEW.weekly_capacity_hours
     AND auth.uid() IS NOT NULL
     AND NOT (private.is_executive(auth.uid()) OR private.can_evaluate(NEW.id, auth.uid())) THEN
    RAISE EXCEPTION 'FORBIDDEN: La capacité hebdomadaire est définie par le responsable.';
  END IF;
  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 4. TASKS: NEW COLUMNS + LIFECYCLE
-- ----------------------------------------------------------------------------
ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS complexity smallint NOT NULL DEFAULT 2,
  ADD COLUMN IF NOT EXISTS estimated_hours numeric(6,2),
  ADD COLUMN IF NOT EXISTS progress smallint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS required_skills text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS completed_at timestamptz,
  ADD COLUMN IF NOT EXISTS meeting_decision_id uuid;

ALTER TABLE public.tasks DROP CONSTRAINT IF EXISTS tasks_complexity_check;
ALTER TABLE public.tasks ADD CONSTRAINT tasks_complexity_check CHECK (complexity BETWEEN 1 AND 5);
ALTER TABLE public.tasks DROP CONSTRAINT IF EXISTS tasks_estimated_hours_check;
ALTER TABLE public.tasks ADD CONSTRAINT tasks_estimated_hours_check
  CHECK (estimated_hours IS NULL OR (estimated_hours > 0 AND estimated_hours <= 1000));
ALTER TABLE public.tasks DROP CONSTRAINT IF EXISTS tasks_progress_check;
ALTER TABLE public.tasks ADD CONSTRAINT tasks_progress_check CHECK (progress BETWEEN 0 AND 100);

CREATE INDEX IF NOT EXISTS tasks_completed_at_idx ON public.tasks(completed_at);
CREATE INDEX IF NOT EXISTS tasks_created_by_idx ON public.tasks(created_by);

-- Backfill completion timestamps for already finished tasks
UPDATE public.tasks SET completed_at = updated_at
WHERE status IN ('APPROVED', 'DONE') AND completed_at IS NULL;

-- Points = complexity x priority factor x effort factor (used by evaluations)
CREATE OR REPLACE FUNCTION private.task_points(p_complexity smallint, p_priority text, p_hours numeric)
RETURNS numeric
LANGUAGE sql IMMUTABLE SET search_path = ''
AS $$
  SELECT round(
    COALESCE(p_complexity, 2)::numeric
    * CASE p_priority WHEN 'LOW' THEN 0.8 WHEN 'HIGH' THEN 1.25 WHEN 'CRITICAL' THEN 1.5 ELSE 1.0 END
    * CASE WHEN p_hours IS NULL THEN 1.0 ELSE LEAST(3.0, GREATEST(0.5, sqrt(p_hours / 4.0))) END
  , 2);
$$;

CREATE OR REPLACE FUNCTION private.task_lifecycle()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  -- In user sessions the completion timestamp is always server-computed
  IF auth.uid() IS NOT NULL THEN
    IF NEW.status IN ('APPROVED', 'DONE') THEN
      IF TG_OP = 'UPDATE' AND OLD.status IN ('APPROVED', 'DONE') THEN
        NEW.completed_at := OLD.completed_at;
      ELSE
        NEW.completed_at := now();
      END IF;
    ELSE
      NEW.completed_at := NULL;
    END IF;
  END IF;

  IF NEW.status IN ('APPROVED', 'DONE') THEN
    NEW.progress := 100;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_task_lifecycle ON public.tasks;
CREATE TRIGGER trg_task_lifecycle
BEFORE INSERT OR UPDATE ON public.tasks
FOR EACH ROW EXECUTE FUNCTION private.task_lifecycle();

-- Final approval authority: Super Admin + General Manager
CREATE OR REPLACE FUNCTION private.enforce_super_admin_approval()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF TG_TABLE_NAME = 'task_submissions' THEN
    IF NEW.status = 'APPROVED' AND (OLD.status IS NULL OR OLD.status <> 'APPROVED') THEN
      IF auth.uid() IS NOT NULL AND NOT private.is_executive(auth.uid()) THEN
        RAISE EXCEPTION 'APPROVAL_VIOLATION: Seuls le Super Admin ou le Manager général peuvent approuver définitivement une soumission.';
      END IF;
      NEW.is_locked := true;
      NEW.approved_by_super_admin_at := now();
      NEW.super_admin_id := COALESCE(auth.uid(), NEW.super_admin_id);
    END IF;

    IF OLD.is_locked = true AND (
      OLD.title IS DISTINCT FROM NEW.title OR
      OLD.description IS DISTINCT FROM NEW.description OR
      OLD.file_urls IS DISTINCT FROM NEW.file_urls
    ) THEN
      RAISE EXCEPTION 'IMMUTABILITY_VIOLATION: Une soumission approuvée est immuable. Créez une nouvelle version.';
    END IF;
  END IF;

  IF TG_TABLE_NAME = 'tasks' THEN
    IF NEW.status = 'APPROVED' AND (OLD.status IS NULL OR OLD.status <> 'APPROVED') THEN
      IF auth.uid() IS NOT NULL AND NOT private.is_executive(auth.uid()) THEN
        RAISE EXCEPTION 'APPROVAL_VIOLATION: Seuls le Super Admin ou le Manager général peuvent valider une tâche au statut APPROVED.';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- Column-level governance on tasks (supersedes the Phase 2.4.4 patch)
CREATE OR REPLACE FUNCTION private.enforce_task_member_immutability()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_caller_id uuid;
BEGIN
  IF session_user IN ('postgres', 'supabase_admin') AND auth.uid() IS NULL AND auth.role() IS NULL THEN
    RETURN NEW;
  END IF;
  IF auth.role() = 'service_role' THEN
    RETURN NEW;
  END IF;

  v_caller_id := auth.uid();
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Session utilisateur valide requise pour modifier une tâche.';
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'FORBIDDEN: Les champs identifiant (id) et date de création (created_at) sont strictement immuables.';
  END IF;

  -- Executives: full operational control
  IF private.is_executive(v_caller_id) THEN
    RETURN NEW;
  END IF;

  -- Department head
  IF private.is_coordinator_of(OLD.department_id, v_caller_id) THEN
    IF NEW.department_id IS DISTINCT FROM OLD.department_id THEN
      RAISE EXCEPTION 'FORBIDDEN: Un chef de département ne peut pas transférer une tâche vers un autre département.';
    END IF;
    IF NEW.created_by IS DISTINCT FROM OLD.created_by THEN
      RAISE EXCEPTION 'FORBIDDEN: L''auteur initial de la tâche (created_by) est immuable.';
    END IF;
    IF OLD.status IN ('SUPER_ADMIN_APPROVAL', 'APPROVED', 'DONE') AND (
      NEW.title IS DISTINCT FROM OLD.title OR
      NEW.description IS DISTINCT FROM OLD.description OR
      NEW.acceptance_criteria IS DISTINCT FROM OLD.acceptance_criteria OR
      NEW.priority IS DISTINCT FROM OLD.priority OR
      NEW.deadline IS DISTINCT FROM OLD.deadline OR
      NEW.start_date IS DISTINCT FROM OLD.start_date OR
      NEW.project_id IS DISTINCT FROM OLD.project_id OR
      NEW.complexity IS DISTINCT FROM OLD.complexity OR
      NEW.estimated_hours IS DISTINCT FROM OLD.estimated_hours OR
      NEW.status IS DISTINCT FROM OLD.status
    ) THEN
      RAISE EXCEPTION 'FORBIDDEN: Impossible de modifier une tâche validée ou en validation finale (statut actuel: %).', OLD.status;
    END IF;
    IF NEW.status IN ('APPROVED', 'DONE') AND (OLD.status IS NULL OR OLD.status NOT IN ('APPROVED', 'DONE')) THEN
      RAISE EXCEPTION 'APPROVAL_VIOLATION: Seuls le Super Admin ou le Manager général peuvent clôturer définitivement une tâche (statut demandé: %).', NEW.status;
    END IF;
    RETURN NEW;
  END IF;

  -- Assigned collaborator
  IF NOT EXISTS (SELECT 1 FROM public.task_assignees WHERE task_id = OLD.id AND user_id = v_caller_id) THEN
    RAISE EXCEPTION 'FORBIDDEN: Vous n''êtes pas assigné à cette tâche.';
  END IF;

  IF NEW.department_id IS DISTINCT FROM OLD.department_id OR
     NEW.project_id IS DISTINCT FROM OLD.project_id OR
     NEW.title IS DISTINCT FROM OLD.title OR
     NEW.description IS DISTINCT FROM OLD.description OR
     NEW.acceptance_criteria IS DISTINCT FROM OLD.acceptance_criteria OR
     NEW.priority IS DISTINCT FROM OLD.priority OR
     NEW.deadline IS DISTINCT FROM OLD.deadline OR
     NEW.start_date IS DISTINCT FROM OLD.start_date OR
     NEW.created_by IS DISTINCT FROM OLD.created_by OR
     NEW.coordinator_id IS DISTINCT FROM OLD.coordinator_id OR
     NEW.complexity IS DISTINCT FROM OLD.complexity OR
     NEW.estimated_hours IS DISTINCT FROM OLD.estimated_hours OR
     NEW.required_skills IS DISTINCT FROM OLD.required_skills OR
     NEW.meeting_decision_id IS DISTINCT FROM OLD.meeting_decision_id THEN
    RAISE EXCEPTION 'FORBIDDEN: Seuls le chef de département ou la direction peuvent modifier la définition de la tâche.';
  END IF;

  IF OLD.status IN ('COORDINATOR_REVIEW', 'SUPER_ADMIN_APPROVAL', 'APPROVED', 'DONE', 'CANCELLED', 'REJECTED') THEN
    IF NEW.status IS DISTINCT FROM OLD.status OR NEW.progress IS DISTINCT FROM OLD.progress THEN
      RAISE EXCEPTION 'FORBIDDEN: Impossible de modifier une tâche en validation ou finalisée (statut actuel: %).', OLD.status;
    END IF;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NEW.status IN ('TODO', 'IN_PROGRESS') THEN
      RETURN NEW;
    END IF;
    IF NEW.status = 'COORDINATOR_REVIEW' THEN
      IF NOT EXISTS (
        SELECT 1 FROM public.task_submissions
        WHERE task_id = OLD.id AND status = 'PENDING_COORDINATOR'
      ) THEN
        RAISE EXCEPTION 'FORBIDDEN: Le passage en validation requiert le dépôt préalable d''un livrable.';
      END IF;
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'FORBIDDEN: Les collaborateurs ne peuvent pas positionner ce statut (statut demandé: %).', NEW.status;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_task_member_immutability ON public.tasks;
CREATE TRIGGER trg_enforce_task_member_immutability
BEFORE UPDATE ON public.tasks
FOR EACH ROW EXECUTE FUNCTION private.enforce_task_member_immutability();

-- Submissions: server-side timestamps (no back-dating through the REST API)
CREATE OR REPLACE FUNCTION private.submission_defaults()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NOT NULL THEN
    NEW.created_at := now();
    NEW.updated_at := now();
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_submission_defaults ON public.task_submissions;
CREATE TRIGGER trg_submission_defaults
BEFORE INSERT ON public.task_submissions
FOR EACH ROW EXECUTE FUNCTION private.submission_defaults();

-- Approval history: department heads may also refuse; executives may close directly
ALTER TABLE public.approval_history DROP CONSTRAINT IF EXISTS approval_history_action_check;
ALTER TABLE public.approval_history ADD CONSTRAINT approval_history_action_check CHECK (action IN (
  'SUBMITTED',
  'COORDINATOR_FORWARDED',
  'COORDINATOR_REQUESTED_REVISION',
  'COORDINATOR_REJECTED',
  'SUPER_ADMIN_APPROVED',
  'SUPER_ADMIN_REJECTED',
  'SUPER_ADMIN_REQUESTED_REVISION'
));

-- ----------------------------------------------------------------------------
-- 5. TASK COMMENTS: MENTIONS
-- ----------------------------------------------------------------------------
ALTER TABLE public.task_comments
  ADD COLUMN IF NOT EXISTS mentions uuid[] NOT NULL DEFAULT '{}';

-- ----------------------------------------------------------------------------
-- 6. MEETINGS: OBJECTIVES, RSVP FIX, DECISIONS
-- ----------------------------------------------------------------------------
ALTER TABLE public.meetings ADD COLUMN IF NOT EXISTS objectives text;

ALTER TABLE public.meeting_attendees DROP CONSTRAINT IF EXISTS meeting_attendees_status_check;
ALTER TABLE public.meeting_attendees
  ADD CONSTRAINT meeting_attendees_status_check
  CHECK (status IN ('INVITED', 'ACCEPTED', 'TENTATIVE', 'DECLINED', 'ATTENDED', 'ABSENT', 'EXCUSED'));

CREATE INDEX IF NOT EXISTS meeting_attendees_user_idx ON public.meeting_attendees(user_id);
CREATE INDEX IF NOT EXISTS meeting_attendees_meeting_idx ON public.meeting_attendees(meeting_id);
CREATE INDEX IF NOT EXISTS meetings_dept_idx ON public.meetings(department_id);

CREATE TABLE IF NOT EXISTS public.meeting_decisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  meeting_id uuid NOT NULL REFERENCES public.meetings(id) ON DELETE CASCADE,
  content text NOT NULL CHECK (char_length(btrim(content)) BETWEEN 2 AND 2000),
  responsible_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  due_date date,
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'IN_PROGRESS', 'DONE', 'CANCELLED')),
  task_id uuid REFERENCES public.tasks(id) ON DELETE SET NULL,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS meeting_decisions_meeting_idx ON public.meeting_decisions(meeting_id);
CREATE INDEX IF NOT EXISTS meeting_decisions_responsible_idx ON public.meeting_decisions(responsible_id);

ALTER TABLE public.tasks DROP CONSTRAINT IF EXISTS tasks_meeting_decision_fkey;
ALTER TABLE public.tasks
  ADD CONSTRAINT tasks_meeting_decision_fkey
  FOREIGN KEY (meeting_decision_id) REFERENCES public.meeting_decisions(id) ON DELETE SET NULL;

-- Keep the decision status in sync with its generated task
CREATE OR REPLACE FUNCTION private.sync_decision_from_task()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NEW.meeting_decision_id IS NOT NULL AND NEW.status IS DISTINCT FROM OLD.status THEN
    UPDATE public.meeting_decisions
    SET status = CASE
      WHEN NEW.status IN ('APPROVED', 'DONE') THEN 'DONE'
      WHEN NEW.status = 'CANCELLED' THEN 'CANCELLED'
      WHEN NEW.status IN ('BACKLOG', 'TODO') THEN 'PENDING'
      ELSE 'IN_PROGRESS' END,
      updated_at = now()
    WHERE id = NEW.meeting_decision_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_decision_from_task ON public.tasks;
CREATE TRIGGER trg_sync_decision_from_task
AFTER UPDATE ON public.tasks
FOR EACH ROW EXECUTE FUNCTION private.sync_decision_from_task();

-- ----------------------------------------------------------------------------
-- 7. EVALUATIONS (weekly / monthly)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.evaluations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  evaluator_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  department_id uuid REFERENCES public.departments(id) ON DELETE SET NULL,
  period_type text NOT NULL CHECK (period_type IN ('WEEKLY', 'MONTHLY')),
  period_start date NOT NULL,
  period_end date NOT NULL,
  quality_score smallint NOT NULL CHECK (quality_score BETWEEN 1 AND 5),
  collaboration_score smallint CHECK (collaboration_score BETWEEN 1 AND 5),
  autonomy_score smallint CHECK (autonomy_score BETWEEN 1 AND 5),
  objective_score numeric(5,2) CHECK (objective_score BETWEEN 0 AND 100),
  final_score numeric(5,2) CHECK (final_score BETWEEN 0 AND 100),
  metrics jsonb NOT NULL DEFAULT '{}'::jsonb,
  strengths text,
  improvements text,
  comment text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT evaluations_period_check CHECK (period_end >= period_start),
  CONSTRAINT uq_evaluation_period UNIQUE (user_id, period_type, period_start)
);

CREATE INDEX IF NOT EXISTS evaluations_user_idx ON public.evaluations(user_id, period_start DESC);
CREATE INDEX IF NOT EXISTS evaluations_dept_idx ON public.evaluations(department_id);

-- ----------------------------------------------------------------------------
-- 8. DOCUMENT MANAGEMENT
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.document_folders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
  parent_id uuid REFERENCES public.document_folders(id) ON DELETE CASCADE,
  department_id uuid REFERENCES public.departments(id) ON DELETE SET NULL,
  project_id uuid REFERENCES public.projects(id) ON DELETE SET NULL,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT document_folders_not_self CHECK (parent_id IS NULL OR parent_id <> id)
);

CREATE UNIQUE INDEX IF NOT EXISTS document_folders_unique_name
  ON public.document_folders (COALESCE(parent_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name));
CREATE INDEX IF NOT EXISTS document_folders_parent_idx ON public.document_folders(parent_id);

CREATE TABLE IF NOT EXISTS public.documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  folder_id uuid REFERENCES public.document_folders(id) ON DELETE SET NULL,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 200),
  description text,
  department_id uuid REFERENCES public.departments(id) ON DELETE SET NULL,
  project_id uuid REFERENCES public.projects(id) ON DELETE SET NULL,
  meeting_id uuid REFERENCES public.meetings(id) ON DELETE SET NULL,
  task_id uuid REFERENCES public.tasks(id) ON DELETE SET NULL,
  visibility text NOT NULL DEFAULT 'TEAM' CHECK (visibility IN ('TEAM', 'DEPARTMENT', 'RESTRICTED')),
  source text NOT NULL DEFAULT 'UPLOAD' CHECK (source IN ('UPLOAD', 'GOOGLE_DRIVE')),
  external_id text,
  external_url text,
  upload_status text NOT NULL DEFAULT 'PENDING' CHECK (upload_status IN ('PENDING', 'READY')),
  current_version integer NOT NULL DEFAULT 1 CHECK (current_version >= 1),
  file_name text NOT NULL,
  mime_type text,
  file_size bigint NOT NULL DEFAULT 0 CHECK (file_size >= 0),
  storage_path text NOT NULL,
  tags text[] NOT NULL DEFAULT '{}',
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS documents_folder_idx ON public.documents(folder_id);
CREATE INDEX IF NOT EXISTS documents_dept_idx ON public.documents(department_id);
CREATE INDEX IF NOT EXISTS documents_project_idx ON public.documents(project_id);
CREATE INDEX IF NOT EXISTS documents_task_idx ON public.documents(task_id);
CREATE INDEX IF NOT EXISTS documents_meeting_idx ON public.documents(meeting_id);

CREATE TABLE IF NOT EXISTS public.document_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id uuid NOT NULL REFERENCES public.documents(id) ON DELETE CASCADE,
  version integer NOT NULL CHECK (version >= 1),
  storage_path text NOT NULL,
  file_name text NOT NULL,
  mime_type text,
  file_size bigint NOT NULL DEFAULT 0,
  note text,
  uploaded_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_document_version UNIQUE (document_id, version)
);

CREATE TABLE IF NOT EXISTS public.document_permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id uuid NOT NULL REFERENCES public.documents(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  permission text NOT NULL DEFAULT 'VIEW' CHECK (permission IN ('VIEW', 'EDIT')),
  granted_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_document_permission UNIQUE (document_id, user_id)
);

CREATE INDEX IF NOT EXISTS document_permissions_user_idx ON public.document_permissions(user_id);

CREATE TABLE IF NOT EXISTS public.document_share_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id uuid NOT NULL REFERENCES public.documents(id) ON DELETE CASCADE,
  token text NOT NULL UNIQUE
    DEFAULT (replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')),
  expires_at timestamptz,
  max_downloads integer CHECK (max_downloads IS NULL OR max_downloads > 0),
  download_count integer NOT NULL DEFAULT 0,
  revoked_at timestamptz,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS document_share_links_doc_idx ON public.document_share_links(document_id);

CREATE OR REPLACE FUNCTION private.has_document_permission(p_doc_id uuid, p_uid uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM public.document_permissions WHERE document_id = p_doc_id AND user_id = p_uid);
$$;

CREATE OR REPLACE FUNCTION private.can_view_document(p_doc_id uuid, p_uid uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.documents d
    WHERE d.id = p_doc_id
      AND private.is_active_user(p_uid)
      AND (
        private.is_executive(p_uid)
        OR d.created_by = p_uid
        OR EXISTS (SELECT 1 FROM public.document_permissions dp WHERE dp.document_id = d.id AND dp.user_id = p_uid)
        OR (d.department_id IS NOT NULL AND private.is_coordinator_of(d.department_id, p_uid))
        OR (d.upload_status = 'READY' AND (
              d.visibility = 'TEAM'
              OR (d.visibility = 'DEPARTMENT' AND d.department_id IS NOT NULL
                  AND private.is_member_of_department(d.department_id, p_uid))
              OR (d.task_id IS NOT NULL AND private.can_view_task(d.task_id, p_uid))
              OR (d.meeting_id IS NOT NULL AND private.can_view_meeting(d.meeting_id, p_uid))
        ))
      )
  );
$$;

CREATE OR REPLACE FUNCTION private.can_edit_document(p_doc_id uuid, p_uid uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.documents d
    WHERE d.id = p_doc_id
      AND private.is_active_user(p_uid)
      AND (
        private.is_executive(p_uid)
        OR d.created_by = p_uid
        OR EXISTS (SELECT 1 FROM public.document_permissions dp
                   WHERE dp.document_id = d.id AND dp.user_id = p_uid AND dp.permission = 'EDIT')
        OR (d.department_id IS NOT NULL AND private.is_coordinator_of(d.department_id, p_uid))
      )
  );
$$;

CREATE OR REPLACE FUNCTION private.share_link_allows(p_object_name text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.document_share_links l
    JOIN public.documents d ON d.id = l.document_id
    WHERE d.storage_path = p_object_name
      AND d.upload_status = 'READY'
      AND l.revoked_at IS NULL
      AND (l.expires_at IS NULL OR l.expires_at > now())
      AND (l.max_downloads IS NULL OR l.download_count < l.max_downloads)
  );
$$;

-- Public share-link resolution (anon callable). Returns nothing when invalid.
CREATE OR REPLACE FUNCTION public.open_share_link(p_token text, p_consume boolean DEFAULT false)
RETURNS TABLE (
  document_id uuid,
  title text,
  file_name text,
  mime_type text,
  file_size bigint,
  storage_path text,
  expires_at timestamptz,
  remaining_downloads integer
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_link public.document_share_links%ROWTYPE;
BEGIN
  IF p_token IS NULL OR char_length(p_token) < 32 OR char_length(p_token) > 128 THEN
    RETURN;
  END IF;

  SELECT * INTO v_link FROM public.document_share_links l
  WHERE l.token = p_token
    AND l.revoked_at IS NULL
    AND (l.expires_at IS NULL OR l.expires_at > now())
    AND (l.max_downloads IS NULL OR l.download_count < l.max_downloads)
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  IF p_consume THEN
    UPDATE public.document_share_links SET download_count = download_count + 1 WHERE id = v_link.id;
    v_link.download_count := v_link.download_count + 1;
  END IF;

  RETURN QUERY
  SELECT d.id, d.title, d.file_name, d.mime_type, d.file_size, d.storage_path, v_link.expires_at,
         CASE WHEN v_link.max_downloads IS NULL THEN NULL
              ELSE GREATEST(0, v_link.max_downloads - v_link.download_count) END
  FROM public.documents d
  WHERE d.id = v_link.document_id AND d.upload_status = 'READY';
END;
$$;

-- Private storage bucket for documents & attachments (50 MB / file)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'documents', 'documents', false, 52428800,
  ARRAY[
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/zip', 'application/x-zip-compressed',
    'text/plain', 'text/csv', 'application/json',
    'image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/svg+xml',
    'video/mp4', 'video/quicktime', 'video/webm',
    'audio/mpeg', 'audio/wav'
  ]
)
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Object name layout: "<document_id>/v<version>-<file name>"
DROP POLICY IF EXISTS "documents_bucket_select" ON storage.objects;
CREATE POLICY "documents_bucket_select" ON storage.objects
FOR SELECT TO authenticated
USING (bucket_id = 'documents'
       AND private.can_view_document(private.try_uuid((storage.foldername(name))[1]), auth.uid()));

DROP POLICY IF EXISTS "documents_bucket_insert" ON storage.objects;
CREATE POLICY "documents_bucket_insert" ON storage.objects
FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'documents'
            AND private.can_edit_document(private.try_uuid((storage.foldername(name))[1]), auth.uid()));

DROP POLICY IF EXISTS "documents_bucket_update" ON storage.objects;
CREATE POLICY "documents_bucket_update" ON storage.objects
FOR UPDATE TO authenticated
USING (bucket_id = 'documents'
       AND private.can_edit_document(private.try_uuid((storage.foldername(name))[1]), auth.uid()));

DROP POLICY IF EXISTS "documents_bucket_delete" ON storage.objects;
CREATE POLICY "documents_bucket_delete" ON storage.objects
FOR DELETE TO authenticated
USING (bucket_id = 'documents'
       AND private.can_edit_document(private.try_uuid((storage.foldername(name))[1]), auth.uid()));

-- Anonymous read only through an active share link (path is unguessable)
DROP POLICY IF EXISTS "documents_bucket_share_link" ON storage.objects;
CREATE POLICY "documents_bucket_share_link" ON storage.objects
FOR SELECT TO anon
USING (bucket_id = 'documents' AND private.share_link_allows(name));

-- Public bucket for profile photos: "<user_id>/<file>" (2 MB, images only)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('avatars', 'avatars', true, 2097152, ARRAY['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
ON CONFLICT (id) DO UPDATE SET public = true, file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "avatars_select" ON storage.objects;
CREATE POLICY "avatars_select" ON storage.objects
FOR SELECT TO authenticated
USING (bucket_id = 'avatars');

DROP POLICY IF EXISTS "avatars_insert_own" ON storage.objects;
CREATE POLICY "avatars_insert_own" ON storage.objects
FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "avatars_update_own" ON storage.objects;
CREATE POLICY "avatars_update_own" ON storage.objects
FOR UPDATE TO authenticated
USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "avatars_delete_own" ON storage.objects;
CREATE POLICY "avatars_delete_own" ON storage.objects
FOR DELETE TO authenticated
USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text);

-- ----------------------------------------------------------------------------
-- 9. GOOGLE DRIVE CONNECTIONS (tokens are AES-GCM encrypted by the app server)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.google_drive_connections (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  google_email text,
  encrypted_refresh_token text NOT NULL,
  encrypted_access_token text,
  access_token_expires_at timestamptz,
  scope text,
  connected_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 10. ACTIVITY LOG: DEPARTMENT SCOPE + AUTOMATIC JOURNAL
-- ----------------------------------------------------------------------------
ALTER TABLE public.activity_logs ADD COLUMN IF NOT EXISTS department_id uuid;
CREATE INDEX IF NOT EXISTS activity_logs_created_idx ON public.activity_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS activity_logs_dept_idx ON public.activity_logs(department_id, created_at DESC);

CREATE OR REPLACE FUNCTION private.log_activity(
  p_action text, p_entity_type text, p_entity_id text,
  p_department_id uuid, p_details jsonb, p_actor uuid DEFAULT NULL
)
RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$
  INSERT INTO public.activity_logs (actor_id, action, entity_type, entity_id, department_id, details)
  VALUES (COALESCE(auth.uid(), p_actor), p_action, p_entity_type, p_entity_id, p_department_id,
          COALESCE(p_details, '{}'::jsonb));
$$;

CREATE OR REPLACE FUNCTION private.journal_tasks()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_changed text[] := '{}';
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM private.log_activity('TASK_CREATED', 'task', NEW.id::text, NEW.department_id,
      jsonb_build_object('title', NEW.title, 'priority', NEW.priority, 'deadline', NEW.deadline), NEW.created_by);
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    PERFORM private.log_activity('TASK_DELETED', 'task', OLD.id::text, OLD.department_id,
      jsonb_build_object('title', OLD.title, 'status', OLD.status), NULL);
    RETURN OLD;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    PERFORM private.log_activity(
      CASE
        WHEN NEW.status = 'APPROVED' OR NEW.status = 'DONE' THEN 'TASK_VALIDATED'
        WHEN NEW.status = 'REJECTED' THEN 'TASK_REJECTED'
        ELSE 'TASK_STATUS_CHANGED' END,
      'task', NEW.id::text, NEW.department_id,
      jsonb_build_object('title', NEW.title, 'from', OLD.status, 'to', NEW.status), NULL);
  END IF;

  IF NEW.title IS DISTINCT FROM OLD.title THEN v_changed := array_append(v_changed, 'title'); END IF;
  IF NEW.description IS DISTINCT FROM OLD.description THEN v_changed := array_append(v_changed, 'description'); END IF;
  IF NEW.priority IS DISTINCT FROM OLD.priority THEN v_changed := array_append(v_changed, 'priority'); END IF;
  IF NEW.deadline IS DISTINCT FROM OLD.deadline THEN v_changed := array_append(v_changed, 'deadline'); END IF;
  IF NEW.start_date IS DISTINCT FROM OLD.start_date THEN v_changed := array_append(v_changed, 'start_date'); END IF;
  IF NEW.complexity IS DISTINCT FROM OLD.complexity THEN v_changed := array_append(v_changed, 'complexity'); END IF;
  IF NEW.estimated_hours IS DISTINCT FROM OLD.estimated_hours THEN v_changed := array_append(v_changed, 'estimated_hours'); END IF;
  IF NEW.project_id IS DISTINCT FROM OLD.project_id THEN v_changed := array_append(v_changed, 'project'); END IF;
  IF NEW.progress IS DISTINCT FROM OLD.progress AND NEW.status IS NOT DISTINCT FROM OLD.status THEN
    v_changed := array_append(v_changed, 'progress');
  END IF;

  IF array_length(v_changed, 1) > 0 THEN
    PERFORM private.log_activity('TASK_UPDATED', 'task', NEW.id::text, NEW.department_id,
      jsonb_build_object('title', NEW.title, 'fields', v_changed, 'progress', NEW.progress), NULL);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_journal_tasks ON public.tasks;
CREATE TRIGGER trg_journal_tasks
AFTER INSERT OR UPDATE OR DELETE ON public.tasks
FOR EACH ROW EXECUTE FUNCTION private.journal_tasks();

CREATE OR REPLACE FUNCTION private.journal_generic()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_row jsonb;
  v_dept uuid;
  v_label text;
BEGIN
  v_row := CASE WHEN TG_OP = 'DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
  v_dept := private.try_uuid(v_row ->> 'department_id');
  v_label := COALESCE(v_row ->> 'title', v_row ->> 'name', v_row ->> 'content', v_row ->> 'file_name');

  IF TG_TABLE_NAME = 'meeting_decisions' THEN
    SELECT m.department_id INTO v_dept FROM public.meetings m WHERE m.id = private.try_uuid(v_row ->> 'meeting_id');
  ELSIF TG_TABLE_NAME = 'task_comments' THEN
    SELECT t.department_id INTO v_dept FROM public.tasks t WHERE t.id = private.try_uuid(v_row ->> 'task_id');
  END IF;

  PERFORM private.log_activity(
    upper(TG_ARGV[0]) || '_' || CASE TG_OP WHEN 'INSERT' THEN 'CREATED' WHEN 'UPDATE' THEN 'UPDATED' ELSE 'DELETED' END,
    CASE WHEN TG_TABLE_NAME = 'task_comments' THEN 'task' ELSE TG_ARGV[0] END,
    CASE WHEN TG_TABLE_NAME = 'task_comments' THEN v_row ->> 'task_id' ELSE v_row ->> 'id' END,
    v_dept,
    jsonb_build_object('label', left(v_label, 160)),
    private.try_uuid(COALESCE(v_row ->> 'created_by', v_row ->> 'user_id', v_row ->> 'evaluator_id'))
  );
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

DROP TRIGGER IF EXISTS trg_journal_meetings ON public.meetings;
CREATE TRIGGER trg_journal_meetings AFTER INSERT OR DELETE OR UPDATE OF status ON public.meetings
FOR EACH ROW EXECUTE FUNCTION private.journal_generic('meeting');

DROP TRIGGER IF EXISTS trg_journal_decisions ON public.meeting_decisions;
CREATE TRIGGER trg_journal_decisions AFTER INSERT OR DELETE ON public.meeting_decisions
FOR EACH ROW EXECUTE FUNCTION private.journal_generic('decision');

DROP TRIGGER IF EXISTS trg_journal_documents ON public.documents;
CREATE TRIGGER trg_journal_documents AFTER INSERT OR DELETE ON public.documents
FOR EACH ROW EXECUTE FUNCTION private.journal_generic('document');

DROP TRIGGER IF EXISTS trg_journal_evaluations ON public.evaluations;
CREATE TRIGGER trg_journal_evaluations AFTER INSERT ON public.evaluations
FOR EACH ROW EXECUTE FUNCTION private.journal_generic('evaluation');

DROP TRIGGER IF EXISTS trg_journal_comments ON public.task_comments;
CREATE TRIGGER trg_journal_comments AFTER INSERT ON public.task_comments
FOR EACH ROW EXECUTE FUNCTION private.journal_generic('comment');

-- ----------------------------------------------------------------------------
-- 11. NOTIFICATIONS ENGINE (database-driven, cannot be skipped by the client)
-- ----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS notifications_dedupe_idx ON public.notifications ((metadata ->> 'dedupe_key'));

CREATE OR REPLACE FUNCTION private.notify(
  p_user uuid, p_title text, p_message text, p_type text, p_link text,
  p_metadata jsonb DEFAULT '{}'::jsonb, p_skip_self boolean DEFAULT true
)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF p_user IS NULL THEN RETURN; END IF;
  IF p_skip_self AND auth.uid() IS NOT NULL AND p_user = auth.uid() THEN RETURN; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_user AND is_active = true) THEN RETURN; END IF;
  IF p_metadata ? 'dedupe_key' AND EXISTS (
    SELECT 1 FROM public.notifications
    WHERE user_id = p_user AND metadata ->> 'dedupe_key' = p_metadata ->> 'dedupe_key'
  ) THEN
    RETURN;
  END IF;

  INSERT INTO public.notifications (user_id, title, message, type, link, metadata)
  VALUES (p_user, left(p_title, 200), left(p_message, 1000), p_type, p_link,
          COALESCE(p_metadata, '{}'::jsonb) || jsonb_build_object('actor_id', auth.uid()));
END;
$$;

CREATE OR REPLACE FUNCTION private.status_label(p_status text)
RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = ''
AS $$
  SELECT CASE p_status
    WHEN 'BACKLOG' THEN 'À faire'
    WHEN 'TODO' THEN 'À faire'
    WHEN 'IN_PROGRESS' THEN 'En cours'
    WHEN 'SUBMITTED' THEN 'En attente de validation'
    WHEN 'COORDINATOR_REVIEW' THEN 'En attente de validation'
    WHEN 'SUPER_ADMIN_APPROVAL' THEN 'En validation finale'
    WHEN 'APPROVED' THEN 'Terminé'
    WHEN 'DONE' THEN 'Terminé'
    WHEN 'REVISION_REQUIRED' THEN 'Révision demandée'
    WHEN 'REJECTED' THEN 'Refusé'
    WHEN 'CANCELLED' THEN 'Annulé'
    ELSE p_status END;
$$;

-- New assignment
CREATE OR REPLACE FUNCTION private.notify_task_assignment()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_task record;
BEGIN
  SELECT id, title, deadline, department_id INTO v_task FROM public.tasks WHERE id = NEW.task_id;
  PERFORM private.notify(
    NEW.user_id,
    'Nouvelle tâche attribuée',
    format('Vous avez été assigné(e) à « %s »%s', v_task.title,
      CASE WHEN v_task.deadline IS NOT NULL
        THEN ' — échéance le ' || to_char(v_task.deadline AT TIME ZONE 'Africa/Tunis', 'DD/MM/YYYY HH24:MI') ELSE '' END),
    'TASK_ASSIGNED',
    '/dashboard/tasks/' || v_task.id,
    jsonb_build_object('task_id', v_task.id)
  );
  PERFORM private.log_activity('TASK_ASSIGNED', 'task', v_task.id::text, v_task.department_id,
    jsonb_build_object('title', v_task.title, 'assignee_id', NEW.user_id), NULL);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_task_assignment ON public.task_assignees;
CREATE TRIGGER trg_notify_task_assignment
AFTER INSERT ON public.task_assignees
FOR EACH ROW EXECUTE FUNCTION private.notify_task_assignment();

-- Status changes / modifications
CREATE OR REPLACE FUNCTION private.notify_task_change()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_assignee uuid;
  v_type text;
  v_title text;
  v_msg text;
  v_coord uuid;
  v_exec uuid;
  v_link text := '/dashboard/tasks/' || NEW.id;
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    v_type := CASE
      WHEN NEW.status IN ('APPROVED', 'DONE') THEN 'TASK_VALIDATED'
      WHEN NEW.status = 'REJECTED' THEN 'TASK_REJECTED'
      WHEN NEW.status = 'REVISION_REQUIRED' THEN 'TASK_REVISION'
      ELSE 'TASK_STATUS' END;
    v_title := CASE v_type
      WHEN 'TASK_VALIDATED' THEN 'Tâche validée ✔'
      WHEN 'TASK_REJECTED' THEN 'Tâche refusée'
      WHEN 'TASK_REVISION' THEN 'Révision demandée'
      ELSE 'Statut de tâche mis à jour' END;
    v_msg := format('« %s » : %s → %s', NEW.title, private.status_label(OLD.status), private.status_label(NEW.status));

    FOR v_assignee IN SELECT user_id FROM public.task_assignees WHERE task_id = NEW.id LOOP
      PERFORM private.notify(v_assignee, v_title, v_msg, v_type, v_link, jsonb_build_object('task_id', NEW.id));
    END LOOP;

    -- Work waiting for the department head
    IF NEW.status IN ('SUBMITTED', 'COORDINATOR_REVIEW') THEN
      SELECT coordinator_id INTO v_coord FROM public.departments WHERE id = NEW.department_id;
      PERFORM private.notify(v_coord, 'Livrable à valider',
        format('« %s » attend votre validation.', NEW.title), 'VALIDATION_REQUEST', v_link,
        jsonb_build_object('task_id', NEW.id));
    END IF;

    -- Work waiting for final approval
    IF NEW.status = 'SUPER_ADMIN_APPROVAL' THEN
      FOR v_exec IN SELECT id FROM public.profiles WHERE role IN ('SUPER_ADMIN', 'MANAGER') AND is_active = true LOOP
        PERFORM private.notify(v_exec, 'Validation finale requise',
          format('« %s » a été validée par le chef de département.', NEW.title), 'VALIDATION_REQUEST', v_link,
          jsonb_build_object('task_id', NEW.id));
      END LOOP;
    END IF;
  ELSIF (NEW.title, NEW.description, NEW.deadline, NEW.priority, NEW.start_date, NEW.complexity)
        IS DISTINCT FROM (OLD.title, OLD.description, OLD.deadline, OLD.priority, OLD.start_date, OLD.complexity) THEN
    v_msg := format('« %s » a été modifiée%s.', NEW.title,
      CASE WHEN NEW.deadline IS DISTINCT FROM OLD.deadline AND NEW.deadline IS NOT NULL
        THEN ' — nouvelle échéance : ' || to_char(NEW.deadline AT TIME ZONE 'Africa/Tunis', 'DD/MM/YYYY HH24:MI')
        ELSE '' END);
    FOR v_assignee IN SELECT user_id FROM public.task_assignees WHERE task_id = NEW.id LOOP
      PERFORM private.notify(v_assignee, 'Tâche modifiée', v_msg, 'TASK_UPDATED', v_link,
        jsonb_build_object('task_id', NEW.id));
    END LOOP;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_task_change ON public.tasks;
CREATE TRIGGER trg_notify_task_change
AFTER UPDATE ON public.tasks
FOR EACH ROW EXECUTE FUNCTION private.notify_task_change();

-- Comments & @mentions
CREATE OR REPLACE FUNCTION private.notify_task_comment()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_task record;
  v_author text;
  v_target uuid;
  v_link text;
BEGIN
  SELECT t.id, t.title, t.created_by, d.coordinator_id
    INTO v_task
  FROM public.tasks t LEFT JOIN public.departments d ON d.id = t.department_id
  WHERE t.id = NEW.task_id;
  SELECT full_name INTO v_author FROM public.profiles WHERE id = NEW.user_id;
  v_link := '/dashboard/tasks/' || NEW.task_id || '#comment-' || NEW.id;

  -- Mentions first (they take precedence over the generic notice)
  FOR v_target IN SELECT DISTINCT unnest(NEW.mentions) LOOP
    IF private.can_view_task(NEW.task_id, v_target) THEN
      PERFORM private.notify(v_target, 'Vous avez été mentionné(e)',
        format('%s vous a mentionné(e) sur « %s » : %s', v_author, v_task.title, left(NEW.content, 140)),
        'MENTION', v_link, jsonb_build_object('task_id', NEW.task_id, 'comment_id', NEW.id));
    END IF;
  END LOOP;

  FOR v_target IN
    SELECT DISTINCT u FROM (
      SELECT ta.user_id AS u FROM public.task_assignees ta WHERE ta.task_id = NEW.task_id
      UNION SELECT v_task.created_by
      UNION SELECT v_task.coordinator_id
    ) s
    WHERE u IS NOT NULL AND u <> NEW.user_id AND NOT (u = ANY (NEW.mentions))
  LOOP
    PERFORM private.notify(v_target, 'Nouveau commentaire',
      format('%s a commenté « %s » : %s', v_author, v_task.title, left(NEW.content, 140)),
      'COMMENT', v_link, jsonb_build_object('task_id', NEW.task_id, 'comment_id', NEW.id));
  END LOOP;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_task_comment ON public.task_comments;
CREATE TRIGGER trg_notify_task_comment
AFTER INSERT ON public.task_comments
FOR EACH ROW EXECUTE FUNCTION private.notify_task_comment();

-- Meeting invitations
CREATE OR REPLACE FUNCTION private.notify_meeting_invite()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_meeting record;
BEGIN
  SELECT id, title, scheduled_at, created_by INTO v_meeting FROM public.meetings WHERE id = NEW.meeting_id;
  IF NEW.user_id = v_meeting.created_by THEN RETURN NEW; END IF;
  PERFORM private.notify(NEW.user_id, 'Invitation à une réunion',
    format('« %s » le %s', v_meeting.title,
      to_char(v_meeting.scheduled_at AT TIME ZONE 'Africa/Tunis', 'DD/MM/YYYY à HH24:MI')),
    'MEETING', '/dashboard/meetings/' || v_meeting.id, jsonb_build_object('meeting_id', v_meeting.id));
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_meeting_invite ON public.meeting_attendees;
CREATE TRIGGER trg_notify_meeting_invite
AFTER INSERT ON public.meeting_attendees
FOR EACH ROW EXECUTE FUNCTION private.notify_meeting_invite();

-- Decision ownership
CREATE OR REPLACE FUNCTION private.notify_decision_owner()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_title text;
BEGIN
  IF NEW.responsible_id IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND NEW.responsible_id IS NOT DISTINCT FROM OLD.responsible_id THEN RETURN NEW; END IF;
  SELECT title INTO v_title FROM public.meetings WHERE id = NEW.meeting_id;
  PERFORM private.notify(NEW.responsible_id, 'Décision de réunion à exécuter',
    format('Réunion « %s » : %s%s', v_title, left(NEW.content, 160),
      CASE WHEN NEW.due_date IS NOT NULL THEN ' (avant le ' || to_char(NEW.due_date, 'DD/MM/YYYY') || ')' ELSE '' END),
    'DECISION', '/dashboard/meetings/' || NEW.meeting_id, jsonb_build_object('decision_id', NEW.id));
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_decision_owner ON public.meeting_decisions;
CREATE TRIGGER trg_notify_decision_owner
AFTER INSERT OR UPDATE OF responsible_id ON public.meeting_decisions
FOR EACH ROW EXECUTE FUNCTION private.notify_decision_owner();

-- Evaluations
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
    'EVALUATION', '/dashboard/users/' || NEW.user_id || '?tab=evaluations',
    jsonb_build_object('evaluation_id', NEW.id));
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_evaluation ON public.evaluations;
CREATE TRIGGER trg_notify_evaluation
AFTER INSERT ON public.evaluations
FOR EACH ROW EXECUTE FUNCTION private.notify_evaluation();

-- Announcements broadcast
CREATE OR REPLACE FUNCTION private.notify_announcement()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_target uuid;
BEGIN
  FOR v_target IN
    SELECT p.id FROM public.profiles p
    WHERE p.is_active = true AND p.id <> NEW.author_id AND (
      NEW.target_audience = 'ALL'
      OR (NEW.target_audience = 'DEPARTMENT' AND NEW.department_id IS NOT NULL
          AND private.is_member_of_department(NEW.department_id, p.id))
      OR (NEW.target_audience IN ('COORDINATORS_ONLY', 'SPECIFIC_ROLES')
          AND (p.role IN ('SUPER_ADMIN', 'MANAGER', 'COORDINATOR')))
    )
  LOOP
    PERFORM private.notify(v_target,
      CASE NEW.priority WHEN 'URGENT' THEN '📣 Annonce urgente' ELSE '📣 Nouvelle annonce' END,
      NEW.title, 'ANNOUNCEMENT', '/dashboard/announcements', jsonb_build_object('announcement_id', NEW.id), false);
  END LOOP;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_announcement ON public.announcements;
CREATE TRIGGER trg_notify_announcement
AFTER INSERT ON public.announcements
FOR EACH ROW EXECUTE FUNCTION private.notify_announcement();

-- Document shared with a member
CREATE OR REPLACE FUNCTION private.notify_document_share()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_title text;
BEGIN
  SELECT title INTO v_title FROM public.documents WHERE id = NEW.document_id;
  PERFORM private.notify(NEW.user_id, 'Document partagé avec vous',
    format('« %s » (%s)', v_title, CASE NEW.permission WHEN 'EDIT' THEN 'modification' ELSE 'lecture' END),
    'DOCUMENT', '/dashboard/documents?doc=' || NEW.document_id, jsonb_build_object('document_id', NEW.document_id));
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_document_share ON public.document_permissions;
CREATE TRIGGER trg_notify_document_share
AFTER INSERT ON public.document_permissions
FOR EACH ROW EXECUTE FUNCTION private.notify_document_share();

-- Live notifications in the header (Supabase Realtime)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1 FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'notifications'
     ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
  END IF;
END
$$;

-- Periodic scan: deadline approaching, overdue tasks, late decisions.
CREATE TABLE IF NOT EXISTS private.job_runs (
  job_name text PRIMARY KEY,
  last_run_at timestamptz NOT NULL
);

CREATE OR REPLACE FUNCTION public.run_deadline_scan(p_force boolean DEFAULT false)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_count integer := 0;
  v_before integer;
  v_last timestamptz;
  r record;
  v_target uuid;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT private.is_active_user(auth.uid()) THEN
    RETURN 0;
  END IF;

  SELECT last_run_at INTO v_last FROM private.job_runs WHERE job_name = 'deadline_scan' FOR UPDATE;
  IF NOT p_force AND v_last IS NOT NULL AND v_last > now() - interval '10 minutes' THEN
    RETURN 0;
  END IF;
  INSERT INTO private.job_runs (job_name, last_run_at) VALUES ('deadline_scan', now())
  ON CONFLICT (job_name) DO UPDATE SET last_run_at = now();

  SELECT count(*) INTO v_before FROM public.notifications;

  -- Deadline within 48 hours
  FOR r IN
    SELECT t.id, t.title, t.deadline
    FROM public.tasks t
    WHERE t.deadline BETWEEN now() AND now() + interval '48 hours'
      AND t.status NOT IN ('APPROVED', 'DONE', 'CANCELLED', 'REJECTED', 'SUPER_ADMIN_APPROVAL', 'COORDINATOR_REVIEW', 'SUBMITTED')
  LOOP
    FOR v_target IN SELECT user_id FROM public.task_assignees WHERE task_id = r.id LOOP
      PERFORM private.notify(v_target, '⏰ Deadline proche',
        format('« %s » arrive à échéance le %s.', r.title, to_char(r.deadline AT TIME ZONE 'Africa/Tunis', 'DD/MM à HH24:MI')),
        'DEADLINE_SOON', '/dashboard/tasks/' || r.id,
        jsonb_build_object('task_id', r.id, 'dedupe_key', 'soon:' || r.id || ':' || extract(epoch FROM r.deadline)::bigint),
        false);
    END LOOP;
  END LOOP;

  -- Overdue
  FOR r IN
    SELECT t.id, t.title, t.deadline, d.coordinator_id
    FROM public.tasks t LEFT JOIN public.departments d ON d.id = t.department_id
    WHERE t.deadline < now()
      AND t.status NOT IN ('APPROVED', 'DONE', 'CANCELLED', 'REJECTED')
  LOOP
    FOR v_target IN SELECT user_id FROM public.task_assignees WHERE task_id = r.id LOOP
      PERFORM private.notify(v_target, '🚨 Tâche en retard',
        format('« %s » a dépassé son échéance (%s).', r.title, to_char(r.deadline AT TIME ZONE 'Africa/Tunis', 'DD/MM à HH24:MI')),
        'OVERDUE', '/dashboard/tasks/' || r.id,
        jsonb_build_object('task_id', r.id, 'dedupe_key', 'late:' || r.id || ':' || extract(epoch FROM r.deadline)::bigint),
        false);
    END LOOP;
    PERFORM private.notify(r.coordinator_id, '🚨 Retard dans votre département',
      format('« %s » est en retard.', r.title), 'OVERDUE', '/dashboard/tasks/' || r.id,
      jsonb_build_object('task_id', r.id, 'dedupe_key', 'late-head:' || r.id || ':' || extract(epoch FROM r.deadline)::bigint),
      false);
  END LOOP;

  -- Meeting decisions past their due date
  FOR r IN
    SELECT md.id, md.content, md.responsible_id, md.meeting_id, md.due_date
    FROM public.meeting_decisions md
    WHERE md.due_date < current_date AND md.status IN ('PENDING', 'IN_PROGRESS')
  LOOP
    PERFORM private.notify(r.responsible_id, 'Décision non exécutée',
      format('Échéance dépassée (%s) : %s', to_char(r.due_date, 'DD/MM/YYYY'), left(r.content, 140)),
      'DECISION_LATE', '/dashboard/meetings/' || r.meeting_id,
      jsonb_build_object('decision_id', r.id, 'dedupe_key', 'decision-late:' || r.id || ':' || r.due_date),
      false);
  END LOOP;

  SELECT count(*) - v_before INTO v_count FROM public.notifications;
  RETURN v_count;
END;
$$;

-- Hourly schedule when pg_cron is available (Supabase: enable "pg_cron" in Database > Extensions)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.schedule('uec-deadline-scan', '7 * * * *', 'SELECT public.run_deadline_scan(true)');
  END IF;
EXCEPTION WHEN others THEN
  RAISE NOTICE 'pg_cron scheduling skipped: %', SQLERRM;
END
$$;

-- ----------------------------------------------------------------------------
-- 12. ANALYTICS & SMART ASSISTANT RPCs
-- ----------------------------------------------------------------------------

-- Per-collaborator performance for a period (complexity-weighted)
CREATE OR REPLACE FUNCTION public.get_team_performance(
  p_start date,
  p_end date,
  p_department_id uuid DEFAULT NULL
)
RETURNS TABLE (
  user_id uuid,
  full_name text,
  avatar_url text,
  job_title text,
  role text,
  department_id uuid,
  department_name text,
  department_color text,
  tasks_assigned integer,
  tasks_completed integer,
  completed_points numeric,
  on_time_completed integer,
  late_completed integer,
  overdue_open integer,
  active_tasks integer,
  completion_rate numeric,
  on_time_rate numeric,
  first_pass_rate numeric,
  revisions integer,
  rejections integer,
  meetings_invited integer,
  meetings_attended integer,
  attendance_rate numeric,
  projects_contributed integer,
  avg_quality numeric,
  productivity_score numeric,
  score numeric
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
WITH bounds AS (
  SELECT p_start::timestamptz AS s, (p_end + 1)::timestamptz AS e
),
members AS (
  SELECT p.id, p.full_name, p.avatar_url, p.job_title, p.role,
         dm.department_id, d.name AS department_name, d.color AS department_color
  FROM public.profiles p
  LEFT JOIN LATERAL (
    SELECT x.department_id FROM public.department_members x
    WHERE x.user_id = p.id ORDER BY x.joined_at LIMIT 1
  ) dm ON true
  LEFT JOIN public.departments d ON d.id = COALESCE(dm.department_id,
    (SELECT id FROM public.departments WHERE coordinator_id = p.id LIMIT 1))
  WHERE p.is_active = true AND p.role NOT IN ('SUPER_ADMIN', 'MANAGER')
),
assign AS (
  SELECT ta.user_id, t.*,
         count(*) OVER (PARTITION BY t.id) AS n_assignees
  FROM public.task_assignees ta
  JOIN public.tasks t ON t.id = ta.task_id
  WHERE t.status <> 'CANCELLED'
),
per_task AS (
  SELECT a.user_id,
         a.id AS task_id,
         a.project_id,
         a.status,
         a.deadline,
         a.completed_at,
         a.created_at,
         private.task_points(a.complexity, a.priority, a.estimated_hours) / a.n_assignees AS pts,
         (SELECT min(s.created_at) FROM public.task_submissions s WHERE s.task_id = a.id) AS delivered_at,
         (SELECT count(*) FROM public.task_submissions s WHERE s.task_id = a.id AND s.status = 'REVISION_REQUIRED') AS n_rev,
         (SELECT count(*) FROM public.task_submissions s WHERE s.task_id = a.id AND s.status = 'REJECTED') AS n_rej
  FROM assign a, bounds b
  WHERE (a.completed_at >= b.s AND a.completed_at < b.e)
     OR (a.deadline >= b.s AND a.deadline < b.e)
     OR (a.created_at >= b.s AND a.created_at < b.e)
     OR (a.completed_at IS NULL AND a.status NOT IN ('APPROVED', 'DONE', 'REJECTED') AND a.created_at < b.e)
),
task_stats AS (
  SELECT pt.user_id,
    count(*) FILTER (WHERE pt.completed_at IS NULL OR pt.completed_at >= b.s OR pt.deadline >= b.s) AS assigned,
    count(*) FILTER (WHERE pt.completed_at >= b.s AND pt.completed_at < b.e) AS completed,
    COALESCE(sum(pt.pts) FILTER (WHERE pt.completed_at >= b.s AND pt.completed_at < b.e), 0) AS points,
    count(*) FILTER (WHERE pt.completed_at >= b.s AND pt.completed_at < b.e AND pt.deadline IS NOT NULL
                     AND COALESCE(pt.delivered_at, pt.completed_at) <= pt.deadline) AS on_time,
    count(*) FILTER (WHERE pt.completed_at >= b.s AND pt.completed_at < b.e AND pt.deadline IS NOT NULL
                     AND COALESCE(pt.delivered_at, pt.completed_at) > pt.deadline) AS late_done,
    count(*) FILTER (WHERE pt.completed_at IS NULL AND pt.status NOT IN ('REJECTED')
                     AND pt.deadline < LEAST(b.e, now())
                     AND pt.status NOT IN ('COORDINATOR_REVIEW', 'SUPER_ADMIN_APPROVAL', 'SUBMITTED')) AS overdue,
    count(*) FILTER (WHERE pt.completed_at IS NULL AND pt.status IN ('BACKLOG', 'TODO', 'IN_PROGRESS', 'REVISION_REQUIRED',
                     'SUBMITTED', 'COORDINATOR_REVIEW', 'SUPER_ADMIN_APPROVAL')) AS active,
    count(*) FILTER (WHERE pt.completed_at >= b.s AND pt.completed_at < b.e AND pt.n_rev = 0 AND pt.n_rej = 0) AS first_pass,
    COALESCE(sum(pt.n_rev), 0) AS revisions,
    COALESCE(sum(pt.n_rej), 0) + count(*) FILTER (WHERE pt.status = 'REJECTED') AS rejections,
    count(DISTINCT pt.project_id) FILTER (WHERE pt.completed_at >= b.s AND pt.completed_at < b.e) AS projects
  FROM per_task pt, bounds b
  GROUP BY pt.user_id
),
meeting_stats AS (
  SELECT ma.user_id,
         count(*) AS invited,
         count(*) FILTER (WHERE ma.status = 'ATTENDED') AS attended
  FROM public.meeting_attendees ma
  JOIN public.meetings m ON m.id = ma.meeting_id, bounds b
  WHERE m.scheduled_at >= b.s AND m.scheduled_at < b.e
    AND m.status = 'COMPLETED'
  GROUP BY ma.user_id
),
eval_stats AS (
  SELECT ev.user_id, avg(ev.quality_score)::numeric AS avg_quality
  FROM public.evaluations ev
  WHERE ev.period_start <= p_end AND ev.period_end >= p_start
  GROUP BY ev.user_id
),
base AS (
  SELECT m.*,
    COALESCE(ts.assigned, 0)::int AS assigned,
    COALESCE(ts.completed, 0)::int AS completed,
    COALESCE(ts.points, 0)::numeric AS points,
    COALESCE(ts.on_time, 0)::int AS on_time,
    COALESCE(ts.late_done, 0)::int AS late_done,
    COALESCE(ts.overdue, 0)::int AS overdue,
    COALESCE(ts.active, 0)::int AS active,
    COALESCE(ts.first_pass, 0)::int AS first_pass,
    COALESCE(ts.revisions, 0)::int AS revisions,
    COALESCE(ts.rejections, 0)::int AS rejections,
    COALESCE(ts.projects, 0)::int AS projects,
    COALESCE(ms.invited, 0)::int AS invited,
    COALESCE(ms.attended, 0)::int AS attended,
    es.avg_quality
  FROM members m
  LEFT JOIN task_stats ts ON ts.user_id = m.id
  LEFT JOIN meeting_stats ms ON ms.user_id = m.id
  LEFT JOIN eval_stats es ON es.user_id = m.id
),
benchmark AS (
  SELECT GREATEST(
    COALESCE(percentile_cont(0.9) WITHIN GROUP (ORDER BY points) FILTER (WHERE points > 0), 0),
    ((p_end - p_start + 1) / 7.0) * 4.0
  )::numeric AS target_points
  FROM base
),
scored AS (
  SELECT b.*,
    CASE WHEN b.assigned > 0 THEN round(100.0 * b.completed / b.assigned, 1) END AS completion_rate,
    CASE WHEN (b.on_time + b.late_done + b.overdue) > 0
         THEN round(100.0 * b.on_time / (b.on_time + b.late_done + b.overdue), 1) END AS on_time_rate,
    CASE WHEN b.completed > 0 THEN round(100.0 * b.first_pass / b.completed, 1) END AS first_pass_rate,
    CASE WHEN b.invited > 0 THEN round(100.0 * b.attended / b.invited, 1) END AS attendance_rate,
    round(LEAST(100, 100.0 * b.points / NULLIF(bm.target_points, 0)), 1) AS productivity
  FROM base b CROSS JOIN benchmark bm
),
final AS (
  SELECT s.*,
    -- quality: blend first-pass rate with manager rating (1..5 -> 0..100)
    CASE
      WHEN s.first_pass_rate IS NOT NULL AND s.avg_quality IS NOT NULL
        THEN 0.5 * s.first_pass_rate + 0.5 * ((s.avg_quality - 1) * 25)
      WHEN s.first_pass_rate IS NOT NULL THEN s.first_pass_rate
      WHEN s.avg_quality IS NOT NULL THEN (s.avg_quality - 1) * 25
    END AS quality,
    CASE
      WHEN s.attendance_rate IS NULL AND s.projects = 0 THEN NULL
      ELSE 0.6 * COALESCE(s.attendance_rate, 70) + 0.4 * LEAST(100, s.projects * 34)
    END AS participation
  FROM scored s
)
SELECT
  f.id, f.full_name, f.avatar_url, f.job_title, f.role, f.department_id, f.department_name, f.department_color,
  f.assigned, f.completed, round(f.points, 2), f.on_time, f.late_done, f.overdue, f.active,
  f.completion_rate, f.on_time_rate, f.first_pass_rate, f.revisions, f.rejections,
  f.invited, f.attended, f.attendance_rate, f.projects,
  round(f.avg_quality, 2), f.productivity,
  CASE WHEN f.assigned = 0 AND f.avg_quality IS NULL THEN NULL ELSE
  round((
      0.35 * f.productivity
    + COALESCE(0.25 * f.on_time_rate, 0)
    + COALESCE(0.20 * f.quality, 0)
    + COALESCE(0.10 * f.completion_rate, 0)
    + COALESCE(0.10 * f.participation, 0)
  ) / (
      0.35
    + CASE WHEN f.on_time_rate IS NULL THEN 0 ELSE 0.25 END
    + CASE WHEN f.quality IS NULL THEN 0 ELSE 0.20 END
    + CASE WHEN f.completion_rate IS NULL THEN 0 ELSE 0.10 END
    + CASE WHEN f.participation IS NULL THEN 0 ELSE 0.10 END
  ), 1) END
FROM final f
WHERE private.is_active_user(auth.uid())
  AND private.can_view_user_metrics(f.id, auth.uid())
  AND (p_department_id IS NULL OR f.department_id = p_department_id)
ORDER BY 27 DESC NULLS LAST, f.full_name;
$$;

-- Weekly trend (completed tasks / points / punctuality)
CREATE OR REPLACE FUNCTION public.get_performance_trend(
  p_weeks integer DEFAULT 8,
  p_department_id uuid DEFAULT NULL,
  p_user_id uuid DEFAULT NULL
)
RETURNS TABLE (
  week_start date,
  completed integer,
  points numeric,
  on_time integer,
  late integer,
  created integer
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
WITH weeks AS (
  SELECT generate_series(
    date_trunc('week', now())::date - (7 * (LEAST(GREATEST(p_weeks, 1), 52) - 1)),
    date_trunc('week', now())::date,
    interval '1 week'
  )::date AS w
),
scope_tasks AS (
  SELECT t.*, private.task_points(t.complexity, t.priority, t.estimated_hours) AS pts,
         (SELECT min(s.created_at) FROM public.task_submissions s WHERE s.task_id = t.id) AS delivered_at
  FROM public.tasks t
  WHERE t.status <> 'CANCELLED'
    AND (p_department_id IS NULL OR t.department_id = p_department_id)
    AND (p_user_id IS NULL OR EXISTS (SELECT 1 FROM public.task_assignees ta WHERE ta.task_id = t.id AND ta.user_id = p_user_id))
    AND (
      private.is_executive(auth.uid())
      OR (p_user_id IS NOT NULL AND private.can_view_user_metrics(p_user_id, auth.uid()))
      OR (p_user_id IS NULL AND private.is_coordinator_of(t.department_id, auth.uid()))
      OR (p_user_id IS NULL AND EXISTS (SELECT 1 FROM public.task_assignees ta WHERE ta.task_id = t.id AND ta.user_id = auth.uid()))
    )
)
SELECT w.w,
  count(st.id) FILTER (WHERE st.completed_at >= w.w AND st.completed_at < w.w + 7)::int,
  COALESCE(round(sum(st.pts) FILTER (WHERE st.completed_at >= w.w AND st.completed_at < w.w + 7), 1), 0),
  count(st.id) FILTER (WHERE st.completed_at >= w.w AND st.completed_at < w.w + 7
                       AND st.deadline IS NOT NULL AND COALESCE(st.delivered_at, st.completed_at) <= st.deadline)::int,
  count(st.id) FILTER (WHERE st.completed_at >= w.w AND st.completed_at < w.w + 7
                       AND st.deadline IS NOT NULL AND COALESCE(st.delivered_at, st.completed_at) > st.deadline)::int,
  count(st.id) FILTER (WHERE st.created_at >= w.w AND st.created_at < w.w + 7)::int
FROM weeks w
LEFT JOIN scope_tasks st ON true
GROUP BY w.w
ORDER BY w.w;
$$;

-- Department progress overview
CREATE OR REPLACE FUNCTION public.get_department_overview()
RETURNS TABLE (
  department_id uuid,
  name text,
  code text,
  color text,
  icon text,
  coordinator_id uuid,
  coordinator_name text,
  members_count integer,
  total_tasks integer,
  active_tasks integer,
  completed_tasks integer,
  overdue_tasks integer,
  pending_validation integer,
  completed_30d integer,
  points_30d numeric,
  on_time_rate_30d numeric,
  progress numeric
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
SELECT d.id, d.name, d.code, d.color, d.icon, d.coordinator_id, cp.full_name,
  (SELECT count(DISTINCT u) FROM (
     SELECT dm.user_id AS u FROM public.department_members dm
     JOIN public.profiles pp ON pp.id = dm.user_id AND pp.is_active
     WHERE dm.department_id = d.id) s)::int,
  count(t.id) FILTER (WHERE t.status <> 'CANCELLED')::int,
  count(t.id) FILTER (WHERE t.status IN ('BACKLOG','TODO','IN_PROGRESS','REVISION_REQUIRED','SUBMITTED','COORDINATOR_REVIEW','SUPER_ADMIN_APPROVAL'))::int,
  count(t.id) FILTER (WHERE t.status IN ('APPROVED','DONE'))::int,
  count(t.id) FILTER (WHERE t.deadline < now() AND t.status IN ('BACKLOG','TODO','IN_PROGRESS','REVISION_REQUIRED'))::int,
  count(t.id) FILTER (WHERE t.status IN ('SUBMITTED','COORDINATOR_REVIEW','SUPER_ADMIN_APPROVAL'))::int,
  count(t.id) FILTER (WHERE t.completed_at > now() - interval '30 days')::int,
  COALESCE(round(sum(private.task_points(t.complexity, t.priority, t.estimated_hours))
           FILTER (WHERE t.completed_at > now() - interval '30 days'), 1), 0),
  round(100.0 * count(t.id) FILTER (WHERE t.completed_at > now() - interval '30 days' AND t.deadline IS NOT NULL AND t.completed_at <= t.deadline)
        / NULLIF(count(t.id) FILTER (WHERE t.completed_at > now() - interval '30 days' AND t.deadline IS NOT NULL), 0), 1),
  COALESCE(round(100.0 * count(t.id) FILTER (WHERE t.status IN ('APPROVED','DONE'))
        / NULLIF(count(t.id) FILTER (WHERE t.status NOT IN ('CANCELLED','REJECTED')), 0), 1), 0)
FROM public.departments d
LEFT JOIN public.profiles cp ON cp.id = d.coordinator_id
LEFT JOIN public.tasks t ON t.department_id = d.id
WHERE d.is_active = true
  AND private.is_active_user(auth.uid())
  AND (private.is_executive(auth.uid()) OR d.id = ANY (private.user_department_ids(auth.uid())))
GROUP BY d.id, cp.full_name
ORDER BY d.name;
$$;

-- Current workload per collaborator (smart deadline / overload detection)
CREATE OR REPLACE FUNCTION public.get_workload(p_department_id uuid DEFAULT NULL)
RETURNS TABLE (
  user_id uuid,
  full_name text,
  avatar_url text,
  job_title text,
  department_id uuid,
  department_name text,
  skills text[],
  capacity_hours integer,
  active_tasks integer,
  active_points numeric,
  remaining_hours numeric,
  due_next_7d integer,
  overdue integer,
  load_ratio numeric,
  load_level text
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
WITH members AS (
  SELECT p.id, p.full_name, p.avatar_url, p.job_title, p.skills, p.weekly_capacity_hours,
         COALESCE(
           (SELECT x.department_id FROM public.department_members x WHERE x.user_id = p.id ORDER BY x.joined_at LIMIT 1),
           (SELECT id FROM public.departments WHERE coordinator_id = p.id LIMIT 1)
         ) AS department_id
  FROM public.profiles p
  WHERE p.is_active = true AND p.role <> 'SUPER_ADMIN'
),
active AS (
  SELECT ta.user_id, t.id, t.deadline, t.progress,
         private.task_points(t.complexity, t.priority, t.estimated_hours) AS pts,
         COALESCE(t.estimated_hours, t.complexity * 3.0) AS hours,
         count(*) OVER (PARTITION BY t.id) AS n
  FROM public.task_assignees ta
  JOIN public.tasks t ON t.id = ta.task_id
  WHERE t.status IN ('BACKLOG','TODO','IN_PROGRESS','REVISION_REQUIRED')
),
agg AS (
  SELECT a.user_id,
         count(*)::int AS active_tasks,
         round(sum(a.pts / a.n), 1) AS points,
         round(sum(a.hours * (100 - a.progress) / 100.0 / a.n), 1) AS remaining,
         count(*) FILTER (WHERE a.deadline BETWEEN now() AND now() + interval '7 days')::int AS due7,
         count(*) FILTER (WHERE a.deadline < now())::int AS overdue,
         -- hours due within the next 7 days (or already late)
         sum(a.hours * (100 - a.progress) / 100.0 / a.n) FILTER (WHERE a.deadline IS NULL OR a.deadline < now() + interval '7 days') AS hours_7d
  FROM active a
  GROUP BY a.user_id
)
SELECT m.id, m.full_name, m.avatar_url, m.job_title, m.department_id, d.name, m.skills, m.weekly_capacity_hours,
  COALESCE(a.active_tasks, 0), COALESCE(a.points, 0), COALESCE(a.remaining, 0),
  COALESCE(a.due7, 0), COALESCE(a.overdue, 0),
  round(COALESCE(a.hours_7d, 0) / m.weekly_capacity_hours, 2),
  CASE
    WHEN COALESCE(a.hours_7d, 0) / m.weekly_capacity_hours > 1.1 OR COALESCE(a.overdue, 0) >= 3 THEN 'OVERLOADED'
    WHEN COALESCE(a.hours_7d, 0) / m.weekly_capacity_hours > 0.8 THEN 'HIGH'
    WHEN COALESCE(a.hours_7d, 0) / m.weekly_capacity_hours > 0.3 THEN 'BALANCED'
    ELSE 'AVAILABLE'
  END
FROM members m
LEFT JOIN agg a ON a.user_id = m.id
LEFT JOIN public.departments d ON d.id = m.department_id
WHERE private.is_active_user(auth.uid())
  AND private.can_view_user_metrics(m.id, auth.uid())
  AND (p_department_id IS NULL OR m.department_id = p_department_id)
ORDER BY 14 DESC, m.full_name;
$$;

-- Smart assignment suggestions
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
  SELECT p.id, p.full_name, p.avatar_url, p.job_title, p.skills, p.weekly_capacity_hours,
    EXISTS (SELECT 1 FROM public.department_members dm WHERE dm.user_id = p.id AND dm.department_id = p_department_id)
      OR EXISTS (SELECT 1 FROM public.departments dd WHERE dd.id = p_department_id AND dd.coordinator_id = p.id) AS same_dept,
    (SELECT d.name FROM public.department_members dm JOIN public.departments d ON d.id = dm.department_id
      WHERE dm.user_id = p.id ORDER BY dm.joined_at LIMIT 1) AS dept_name
  FROM public.profiles p
  WHERE p.is_active = true AND p.role IN ('MEMBER', 'COORDINATOR')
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
  AND (s.same_dept OR cardinality(s.matched) > 0)
ORDER BY s.sc DESC, s.full_name
LIMIT LEAST(GREATEST(COALESCE(p_limit, 5), 1), 20);
$$;

-- Planning conflicts for meeting participants
CREATE OR REPLACE FUNCTION public.get_meeting_conflicts(
  p_user_ids uuid[],
  p_start timestamptz,
  p_duration_min integer,
  p_exclude_meeting uuid DEFAULT NULL
)
RETURNS TABLE (
  user_id uuid,
  full_name text,
  conflict_type text,
  label text,
  starts_at timestamptz,
  ends_at timestamptz
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
SELECT ma.user_id, p.full_name, 'MEETING',
  CASE WHEN private.can_view_meeting(m.id, auth.uid()) THEN m.title ELSE 'Réunion (privée)' END,
  m.scheduled_at, m.scheduled_at + make_interval(mins => m.duration_min)
FROM public.meeting_attendees ma
JOIN public.meetings m ON m.id = ma.meeting_id
JOIN public.profiles p ON p.id = ma.user_id
WHERE ma.user_id = ANY (p_user_ids)
  AND ma.status NOT IN ('DECLINED')
  AND m.status IN ('SCHEDULED', 'IN_PROGRESS')
  AND (p_exclude_meeting IS NULL OR m.id <> p_exclude_meeting)
  AND tstzrange(m.scheduled_at, m.scheduled_at + make_interval(mins => m.duration_min))
      && tstzrange(p_start, p_start + make_interval(mins => GREATEST(p_duration_min, 5)))
  AND private.is_active_user(auth.uid())
  AND (private.is_executive(auth.uid()) OR cardinality(private.coordinated_department_ids(auth.uid())) > 0)
UNION ALL
SELECT ta.user_id, p.full_name, 'DEADLINE', t.title, t.deadline, t.deadline
FROM public.task_assignees ta
JOIN public.tasks t ON t.id = ta.task_id
JOIN public.profiles p ON p.id = ta.user_id
WHERE ta.user_id = ANY (p_user_ids)
  AND t.status IN ('BACKLOG','TODO','IN_PROGRESS','REVISION_REQUIRED')
  AND t.priority IN ('HIGH', 'CRITICAL')
  AND t.deadline BETWEEN p_start - interval '2 hours' AND p_start + make_interval(mins => GREATEST(p_duration_min, 5)) + interval '2 hours'
  AND private.is_active_user(auth.uid())
  AND (private.is_executive(auth.uid()) OR cardinality(private.coordinated_department_ids(auth.uid())) > 0)
ORDER BY 5;
$$;

-- Tasks at risk (RLS applies: caller only sees tasks he can see)
CREATE OR REPLACE FUNCTION public.get_at_risk_tasks(p_limit integer DEFAULT 20)
RETURNS TABLE (
  task_id uuid,
  title text,
  department_id uuid,
  status text,
  priority text,
  deadline timestamptz,
  progress smallint,
  risk_level text,
  reason text
)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$
SELECT t.id, t.title, t.department_id, t.status, t.priority, t.deadline, t.progress,
  CASE
    WHEN t.deadline < now() THEN 'CRITICAL'
    WHEN t.deadline < now() + interval '48 hours' AND t.status IN ('BACKLOG', 'TODO') THEN 'HIGH'
    ELSE 'MEDIUM'
  END,
  CASE
    WHEN t.deadline < now() THEN 'Échéance dépassée depuis ' ||
      CASE WHEN now() - t.deadline > interval '1 day'
           THEN extract(day FROM now() - t.deadline)::int || ' j' ELSE extract(hour FROM now() - t.deadline)::int || ' h' END
    WHEN t.deadline < now() + interval '48 hours' AND t.status IN ('BACKLOG', 'TODO') THEN 'Pas encore démarrée, échéance < 48 h'
    WHEN t.deadline < now() + interval '48 hours' THEN 'Échéance < 48 h, avancement ' || t.progress || ' %'
    ELSE 'Retard d''avancement (' || t.progress || ' % réalisé pour ' ||
      round(100 * extract(epoch FROM now() - COALESCE(t.start_date::timestamptz, t.created_at))
        / NULLIF(extract(epoch FROM t.deadline - COALESCE(t.start_date::timestamptz, t.created_at)), 0)) || ' % du temps écoulé)'
  END
FROM public.tasks t
WHERE t.status IN ('BACKLOG','TODO','IN_PROGRESS','REVISION_REQUIRED')
  AND t.deadline IS NOT NULL
  AND (
    t.deadline < now() + interval '48 hours'
    OR (
      t.deadline > COALESCE(t.start_date::timestamptz, t.created_at)
      AND (extract(epoch FROM now() - COALESCE(t.start_date::timestamptz, t.created_at))
           / NULLIF(extract(epoch FROM t.deadline - COALESCE(t.start_date::timestamptz, t.created_at)), 0)) * 100
           - t.progress > 40
    )
  )
ORDER BY t.deadline
LIMIT LEAST(GREATEST(COALESCE(p_limit, 20), 1), 100);
$$;

-- Public, side-effect free label helper (usable by SECURITY INVOKER functions)
CREATE OR REPLACE FUNCTION public.task_status_label(p_status text)
RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = ''
AS $$
  SELECT CASE p_status
    WHEN 'BACKLOG' THEN 'À faire' WHEN 'TODO' THEN 'À faire' WHEN 'IN_PROGRESS' THEN 'En cours'
    WHEN 'SUBMITTED' THEN 'En attente de validation' WHEN 'COORDINATOR_REVIEW' THEN 'En attente de validation'
    WHEN 'SUPER_ADMIN_APPROVAL' THEN 'En validation finale' WHEN 'APPROVED' THEN 'Terminé' WHEN 'DONE' THEN 'Terminé'
    WHEN 'REVISION_REQUIRED' THEN 'Révision demandée' WHEN 'REJECTED' THEN 'Refusé' WHEN 'CANCELLED' THEN 'Annulé'
    ELSE p_status END;
$$;

-- Global search (RLS applies)
CREATE OR REPLACE FUNCTION public.global_search(p_query text, p_limit integer DEFAULT 20)
RETURNS TABLE (
  kind text,
  id uuid,
  title text,
  subtitle text,
  url text
)
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  v_q text;
  v_lim integer := LEAST(GREATEST(COALESCE(p_limit, 20), 1), 50);
BEGIN
  v_q := btrim(COALESCE(p_query, ''));
  IF char_length(v_q) < 2 THEN RETURN; END IF;
  v_q := '%' || replace(replace(replace(left(v_q, 80), '\', '\\'), '%', '\%'), '_', '\_') || '%';

  RETURN QUERY
  (SELECT 'task'::text, t.id, t.title, public.task_status_label(t.status), '/dashboard/tasks/' || t.id
     FROM public.tasks t WHERE t.title ILIKE v_q OR t.description ILIKE v_q
     ORDER BY t.updated_at DESC LIMIT v_lim)
  UNION ALL
  (SELECT 'project', p.id, p.title, p.code, '/dashboard/projects?project=' || p.id
     FROM public.projects p WHERE p.title ILIKE v_q OR p.code ILIKE v_q
     ORDER BY p.updated_at DESC LIMIT v_lim)
  UNION ALL
  (SELECT 'meeting', m.id, m.title, to_char(m.scheduled_at AT TIME ZONE 'Africa/Tunis', 'DD/MM/YYYY HH24:MI'),
          '/dashboard/meetings/' || m.id
     FROM public.meetings m WHERE m.title ILIKE v_q OR m.description ILIKE v_q
     ORDER BY m.scheduled_at DESC LIMIT v_lim)
  UNION ALL
  (SELECT 'document', d.id, d.title, d.file_name, '/dashboard/documents?doc=' || d.id
     FROM public.documents d WHERE d.upload_status = 'READY' AND (d.title ILIKE v_q OR d.file_name ILIKE v_q)
     ORDER BY d.updated_at DESC LIMIT v_lim)
  UNION ALL
  (SELECT 'member', pr.id, pr.full_name, COALESCE(pr.job_title, pr.email), '/dashboard/users/' || pr.id
     FROM public.profiles pr WHERE pr.is_active AND (pr.full_name ILIKE v_q OR pr.email ILIKE v_q OR pr.job_title ILIKE v_q)
     ORDER BY pr.full_name LIMIT v_lim)
  UNION ALL
  (SELECT 'announcement', a.id, a.title, to_char(a.published_at, 'DD/MM/YYYY'), '/dashboard/announcements'
     FROM public.announcements a WHERE a.title ILIKE v_q OR a.content ILIKE v_q
     ORDER BY a.published_at DESC LIMIT v_lim);
END;
$$;

-- ----------------------------------------------------------------------------
-- 13. ROW LEVEL SECURITY — NEW TABLES + FIXES
-- ----------------------------------------------------------------------------
ALTER TABLE public.meeting_decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.evaluations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_folders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_share_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.google_drive_connections ENABLE ROW LEVEL SECURITY;

-- FIX (SEC-F01): projects_select referenced pm.id instead of projects.id
DROP POLICY IF EXISTS "projects_select" ON public.projects;
CREATE POLICY "projects_select" ON public.projects
FOR SELECT TO authenticated
USING (
  private.is_coordinator_of(projects.department_id, auth.uid())
  OR projects.manager_id = auth.uid()
  OR private.is_project_member(projects.id, auth.uid())
  OR private.has_task_in_project(projects.id, auth.uid())
);

-- FIX: project_members_manage queried projects under RLS, which queried project_members
-- again ("infinite recursion detected in policy for relation projects").
DROP POLICY IF EXISTS "project_members_manage" ON public.project_members;
CREATE POLICY "project_members_manage" ON public.project_members
FOR ALL TO authenticated
USING (private.can_manage_project(project_members.project_id, auth.uid()))
WITH CHECK (private.can_manage_project(project_members.project_id, auth.uid()));

-- FIX (SEC-F01): tasks_select / tasks_update referenced ta.id instead of tasks.id
DROP POLICY IF EXISTS "tasks_select" ON public.tasks;
CREATE POLICY "tasks_select" ON public.tasks
FOR SELECT TO authenticated
USING (
  private.is_coordinator_of(tasks.department_id, auth.uid())
  OR tasks.created_by = auth.uid()
  OR private.is_task_assignee(tasks.id, auth.uid())
);

DROP POLICY IF EXISTS "tasks_update" ON public.tasks;
CREATE POLICY "tasks_update" ON public.tasks
FOR UPDATE TO authenticated
USING (
  private.is_coordinator_of(tasks.department_id, auth.uid())
  OR private.is_task_assignee(tasks.id, auth.uid())
)
WITH CHECK (
  private.is_coordinator_of(tasks.department_id, auth.uid())
  OR private.is_task_assignee(tasks.id, auth.uid())
);

-- Profiles: leadership can maintain fonction / skills / capacity of their people
-- (role & active status stay Super Admin only, enforced by trigger)
DROP POLICY IF EXISTS "profiles_update_self" ON public.profiles;
CREATE POLICY "profiles_update_self" ON public.profiles
FOR UPDATE TO authenticated
USING (id = auth.uid() OR private.is_executive(auth.uid()) OR private.can_evaluate(id, auth.uid()))
WITH CHECK (id = auth.uid() OR private.is_executive(auth.uid()) OR private.can_evaluate(id, auth.uid()));

-- FIX: submissions_insert compared ta.task_id with itself (any assignee could submit on any task)
DROP POLICY IF EXISTS "submissions_insert" ON public.task_submissions;
CREATE POLICY "submissions_insert" ON public.task_submissions
FOR INSERT TO authenticated
WITH CHECK (
  submitted_by = auth.uid()
  AND private.is_task_assignee(task_submissions.task_id, auth.uid())
);

-- FIX (SEC-F01): meetings_select referenced ma.id instead of meetings.id
DROP POLICY IF EXISTS "meetings_select" ON public.meetings;
-- Evaluated on the row itself (works for INSERT ... RETURNING)
CREATE POLICY "meetings_select" ON public.meetings
FOR SELECT TO authenticated
USING (
  private.is_executive(auth.uid())
  OR meetings.created_by = auth.uid()
  OR (meetings.department_id IS NOT NULL AND private.is_member_of_department(meetings.department_id, auth.uid()))
  OR private.is_meeting_attendee(meetings.id, auth.uid())
);

DROP POLICY IF EXISTS "meetings_manage" ON public.meetings;
DROP POLICY IF EXISTS "meetings_insert" ON public.meetings;
CREATE POLICY "meetings_insert" ON public.meetings
FOR INSERT TO authenticated
WITH CHECK (
  created_by = auth.uid() AND (
    private.is_executive(auth.uid())
    OR (department_id IS NOT NULL AND private.is_coordinator_of(department_id, auth.uid()))
  )
);
DROP POLICY IF EXISTS "meetings_update" ON public.meetings;
CREATE POLICY "meetings_update" ON public.meetings
FOR UPDATE TO authenticated
USING (private.can_manage_meeting(meetings.id, auth.uid()))
WITH CHECK (
  private.is_executive(auth.uid())
  OR (department_id IS NOT NULL AND private.is_coordinator_of(department_id, auth.uid()))
);
DROP POLICY IF EXISTS "meetings_delete" ON public.meetings;
CREATE POLICY "meetings_delete" ON public.meetings
FOR DELETE TO authenticated
USING (private.can_manage_meeting(meetings.id, auth.uid()));

-- Meeting attendees (previously RLS-enabled without any policy)
DROP POLICY IF EXISTS "meeting_attendees_select" ON public.meeting_attendees;
CREATE POLICY "meeting_attendees_select" ON public.meeting_attendees
FOR SELECT TO authenticated
USING (private.can_view_meeting(meeting_id, auth.uid()));

DROP POLICY IF EXISTS "meeting_attendees_insert" ON public.meeting_attendees;
CREATE POLICY "meeting_attendees_insert" ON public.meeting_attendees
FOR INSERT TO authenticated
WITH CHECK (
  private.can_manage_meeting(meeting_id, auth.uid())
  OR (user_id = auth.uid() AND status IN ('ACCEPTED', 'DECLINED', 'TENTATIVE')
      AND private.can_view_meeting(meeting_id, auth.uid()))
);

DROP POLICY IF EXISTS "meeting_attendees_update" ON public.meeting_attendees;
CREATE POLICY "meeting_attendees_update" ON public.meeting_attendees
FOR UPDATE TO authenticated
USING (private.can_manage_meeting(meeting_id, auth.uid()) OR user_id = auth.uid())
WITH CHECK (
  private.can_manage_meeting(meeting_id, auth.uid())
  OR (user_id = auth.uid() AND status IN ('ACCEPTED', 'DECLINED', 'TENTATIVE'))
);

DROP POLICY IF EXISTS "meeting_attendees_delete" ON public.meeting_attendees;
CREATE POLICY "meeting_attendees_delete" ON public.meeting_attendees
FOR DELETE TO authenticated
USING (private.can_manage_meeting(meeting_id, auth.uid()));

-- Meeting minutes (previously without policy)
DROP POLICY IF EXISTS "meeting_minutes_select" ON public.meeting_minutes;
CREATE POLICY "meeting_minutes_select" ON public.meeting_minutes
FOR SELECT TO authenticated
USING (private.can_view_meeting(meeting_id, auth.uid()));

DROP POLICY IF EXISTS "meeting_minutes_manage" ON public.meeting_minutes;
CREATE POLICY "meeting_minutes_manage" ON public.meeting_minutes
FOR ALL TO authenticated
USING (private.can_manage_meeting(meeting_id, auth.uid()))
WITH CHECK (private.can_manage_meeting(meeting_id, auth.uid()) AND recorded_by = auth.uid());

-- Meeting decisions
DROP POLICY IF EXISTS "meeting_decisions_select" ON public.meeting_decisions;
CREATE POLICY "meeting_decisions_select" ON public.meeting_decisions
FOR SELECT TO authenticated
USING (private.can_view_meeting(meeting_id, auth.uid()) OR responsible_id = auth.uid());

DROP POLICY IF EXISTS "meeting_decisions_insert" ON public.meeting_decisions;
CREATE POLICY "meeting_decisions_insert" ON public.meeting_decisions
FOR INSERT TO authenticated
WITH CHECK (private.can_manage_meeting(meeting_id, auth.uid()) AND created_by = auth.uid());

DROP POLICY IF EXISTS "meeting_decisions_update" ON public.meeting_decisions;
CREATE POLICY "meeting_decisions_update" ON public.meeting_decisions
FOR UPDATE TO authenticated
USING (private.can_manage_meeting(meeting_id, auth.uid()) OR responsible_id = auth.uid())
WITH CHECK (private.can_manage_meeting(meeting_id, auth.uid()) OR responsible_id = auth.uid());

DROP POLICY IF EXISTS "meeting_decisions_delete" ON public.meeting_decisions;
CREATE POLICY "meeting_decisions_delete" ON public.meeting_decisions
FOR DELETE TO authenticated
USING (private.can_manage_meeting(meeting_id, auth.uid()));

-- Task comments
DROP POLICY IF EXISTS "task_comments_select" ON public.task_comments;
CREATE POLICY "task_comments_select" ON public.task_comments
FOR SELECT TO authenticated
USING (private.can_view_task(task_id, auth.uid()));

DROP POLICY IF EXISTS "task_comments_insert" ON public.task_comments;
CREATE POLICY "task_comments_insert" ON public.task_comments
FOR INSERT TO authenticated
WITH CHECK (user_id = auth.uid() AND private.can_view_task(task_id, auth.uid()));

DROP POLICY IF EXISTS "task_comments_update" ON public.task_comments;
CREATE POLICY "task_comments_update" ON public.task_comments
FOR UPDATE TO authenticated
USING (user_id = auth.uid())
WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "task_comments_delete" ON public.task_comments;
CREATE POLICY "task_comments_delete" ON public.task_comments
FOR DELETE TO authenticated
USING (
  user_id = auth.uid()
  OR EXISTS (SELECT 1 FROM public.tasks t WHERE t.id = task_comments.task_id
             AND private.is_coordinator_of(t.department_id, auth.uid()))
);

-- Task attachments (legacy table, now usable)
DROP POLICY IF EXISTS "task_attachments_select" ON public.task_attachments;
CREATE POLICY "task_attachments_select" ON public.task_attachments
FOR SELECT TO authenticated
USING (private.can_view_task(task_id, auth.uid()));

DROP POLICY IF EXISTS "task_attachments_insert" ON public.task_attachments;
CREATE POLICY "task_attachments_insert" ON public.task_attachments
FOR INSERT TO authenticated
WITH CHECK (uploaded_by = auth.uid() AND private.can_view_task(task_id, auth.uid()));

DROP POLICY IF EXISTS "task_attachments_delete" ON public.task_attachments;
CREATE POLICY "task_attachments_delete" ON public.task_attachments
FOR DELETE TO authenticated
USING (uploaded_by = auth.uid() OR EXISTS (
  SELECT 1 FROM public.tasks t WHERE t.id = task_attachments.task_id
  AND private.is_coordinator_of(t.department_id, auth.uid())));

-- Notifications: own delete + controlled insert
DROP POLICY IF EXISTS "notifications_delete_own" ON public.notifications;
CREATE POLICY "notifications_delete_own" ON public.notifications
FOR DELETE TO authenticated
USING (user_id = auth.uid());

DROP POLICY IF EXISTS "notifications_insert_controlled" ON public.notifications;
CREATE POLICY "notifications_insert_controlled" ON public.notifications
FOR INSERT TO authenticated
WITH CHECK (
  private.is_active_user(auth.uid()) AND (
    user_id = auth.uid()
    OR private.is_executive(auth.uid())
    OR cardinality(private.coordinated_department_ids(auth.uid())) > 0
    -- collaborators may only notify their leadership (requests, loans, ...)
    OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = notifications.user_id
               AND p.role IN ('SUPER_ADMIN', 'MANAGER', 'COORDINATOR'))
  )
);

-- Activity log visibility
DROP POLICY IF EXISTS "activity_logs_select" ON public.activity_logs;
CREATE POLICY "activity_logs_select" ON public.activity_logs
FOR SELECT TO authenticated
USING (
  private.is_executive(auth.uid())
  OR actor_id = auth.uid()
  OR (department_id IS NOT NULL AND department_id = ANY (private.coordinated_department_ids(auth.uid())))
  OR (entity_type = 'task' AND private.can_view_task(private.try_uuid(entity_id), auth.uid()))
);

-- Evaluations
DROP POLICY IF EXISTS "evaluations_select" ON public.evaluations;
CREATE POLICY "evaluations_select" ON public.evaluations
FOR SELECT TO authenticated
USING (
  user_id = auth.uid()
  OR evaluator_id = auth.uid()
  OR private.can_view_user_metrics(user_id, auth.uid())
);

DROP POLICY IF EXISTS "evaluations_insert" ON public.evaluations;
CREATE POLICY "evaluations_insert" ON public.evaluations
FOR INSERT TO authenticated
WITH CHECK (evaluator_id = auth.uid() AND private.can_evaluate(user_id, auth.uid()));

DROP POLICY IF EXISTS "evaluations_update" ON public.evaluations;
CREATE POLICY "evaluations_update" ON public.evaluations
FOR UPDATE TO authenticated
USING (evaluator_id = auth.uid() OR private.is_executive(auth.uid()))
WITH CHECK (private.can_evaluate(user_id, auth.uid()));

DROP POLICY IF EXISTS "evaluations_delete" ON public.evaluations;
CREATE POLICY "evaluations_delete" ON public.evaluations
FOR DELETE TO authenticated
USING (private.is_executive(auth.uid()));

-- Document folders
DROP POLICY IF EXISTS "document_folders_select" ON public.document_folders;
CREATE POLICY "document_folders_select" ON public.document_folders
FOR SELECT TO authenticated
USING (private.is_active_user(auth.uid()));

DROP POLICY IF EXISTS "document_folders_insert" ON public.document_folders;
CREATE POLICY "document_folders_insert" ON public.document_folders
FOR INSERT TO authenticated
WITH CHECK (
  created_by = auth.uid() AND private.is_active_user(auth.uid())
  AND (department_id IS NULL OR private.is_member_of_department(department_id, auth.uid()))
);

DROP POLICY IF EXISTS "document_folders_update" ON public.document_folders;
CREATE POLICY "document_folders_update" ON public.document_folders
FOR UPDATE TO authenticated
USING (
  created_by = auth.uid() OR private.is_executive(auth.uid())
  OR (department_id IS NOT NULL AND private.is_coordinator_of(department_id, auth.uid()))
)
WITH CHECK (department_id IS NULL OR private.is_member_of_department(department_id, auth.uid()));

DROP POLICY IF EXISTS "document_folders_delete" ON public.document_folders;
CREATE POLICY "document_folders_delete" ON public.document_folders
FOR DELETE TO authenticated
USING (
  created_by = auth.uid() OR private.is_executive(auth.uid())
  OR (department_id IS NOT NULL AND private.is_coordinator_of(department_id, auth.uid()))
);

-- Documents
DROP POLICY IF EXISTS "documents_select" ON public.documents;
-- Evaluated on the row itself (works for INSERT ... RETURNING)
CREATE POLICY "documents_select" ON public.documents
FOR SELECT TO authenticated
USING (
  private.is_active_user(auth.uid()) AND (
    private.is_executive(auth.uid())
    OR documents.created_by = auth.uid()
    OR private.has_document_permission(documents.id, auth.uid())
    OR (documents.department_id IS NOT NULL AND private.is_coordinator_of(documents.department_id, auth.uid()))
    OR (documents.upload_status = 'READY' AND (
          documents.visibility = 'TEAM'
          OR (documents.visibility = 'DEPARTMENT' AND documents.department_id IS NOT NULL
              AND private.is_member_of_department(documents.department_id, auth.uid()))
          OR (documents.task_id IS NOT NULL AND private.can_view_task(documents.task_id, auth.uid()))
          OR (documents.meeting_id IS NOT NULL AND private.can_view_meeting(documents.meeting_id, auth.uid()))
    ))
  )
);

DROP POLICY IF EXISTS "documents_insert" ON public.documents;
CREATE POLICY "documents_insert" ON public.documents
FOR INSERT TO authenticated
WITH CHECK (
  created_by = auth.uid() AND private.is_active_user(auth.uid())
  AND (department_id IS NULL OR private.is_member_of_department(department_id, auth.uid()))
  AND (task_id IS NULL OR private.can_view_task(task_id, auth.uid()))
  AND (meeting_id IS NULL OR private.can_view_meeting(meeting_id, auth.uid()))
);

DROP POLICY IF EXISTS "documents_update" ON public.documents;
CREATE POLICY "documents_update" ON public.documents
FOR UPDATE TO authenticated
USING (private.can_edit_document(id, auth.uid()))
WITH CHECK (department_id IS NULL OR private.is_member_of_department(department_id, auth.uid()));

DROP POLICY IF EXISTS "documents_delete" ON public.documents;
CREATE POLICY "documents_delete" ON public.documents
FOR DELETE TO authenticated
USING (private.can_edit_document(id, auth.uid()));

-- Document versions
DROP POLICY IF EXISTS "document_versions_select" ON public.document_versions;
CREATE POLICY "document_versions_select" ON public.document_versions
FOR SELECT TO authenticated
USING (private.can_view_document(document_id, auth.uid()));

DROP POLICY IF EXISTS "document_versions_insert" ON public.document_versions;
CREATE POLICY "document_versions_insert" ON public.document_versions
FOR INSERT TO authenticated
WITH CHECK (uploaded_by = auth.uid() AND private.can_edit_document(document_id, auth.uid()));

-- Document permissions
DROP POLICY IF EXISTS "document_permissions_select" ON public.document_permissions;
CREATE POLICY "document_permissions_select" ON public.document_permissions
FOR SELECT TO authenticated
USING (user_id = auth.uid() OR private.can_edit_document(document_id, auth.uid()));

DROP POLICY IF EXISTS "document_permissions_manage" ON public.document_permissions;
CREATE POLICY "document_permissions_manage" ON public.document_permissions
FOR ALL TO authenticated
USING (private.can_edit_document(document_id, auth.uid()))
WITH CHECK (private.can_edit_document(document_id, auth.uid()) AND granted_by = auth.uid());

-- Share links
DROP POLICY IF EXISTS "document_share_links_select" ON public.document_share_links;
CREATE POLICY "document_share_links_select" ON public.document_share_links
FOR SELECT TO authenticated
USING (private.can_edit_document(document_id, auth.uid()));

DROP POLICY IF EXISTS "document_share_links_insert" ON public.document_share_links;
CREATE POLICY "document_share_links_insert" ON public.document_share_links
FOR INSERT TO authenticated
WITH CHECK (created_by = auth.uid() AND private.can_edit_document(document_id, auth.uid()));

DROP POLICY IF EXISTS "document_share_links_update" ON public.document_share_links;
CREATE POLICY "document_share_links_update" ON public.document_share_links
FOR UPDATE TO authenticated
USING (private.can_edit_document(document_id, auth.uid()))
WITH CHECK (private.can_edit_document(document_id, auth.uid()));

DROP POLICY IF EXISTS "document_share_links_delete" ON public.document_share_links;
CREATE POLICY "document_share_links_delete" ON public.document_share_links
FOR DELETE TO authenticated
USING (private.can_edit_document(document_id, auth.uid()));

-- Google Drive connections: strictly owner-only
DROP POLICY IF EXISTS "google_drive_owner" ON public.google_drive_connections;
CREATE POLICY "google_drive_owner" ON public.google_drive_connections
FOR ALL TO authenticated
USING (user_id = auth.uid())
WITH CHECK (user_id = auth.uid());

-- Legacy modules: missing mutation policies
DROP POLICY IF EXISTS "media_update" ON public.media_files;
CREATE POLICY "media_update" ON public.media_files
FOR UPDATE TO authenticated
USING (uploaded_by = auth.uid() OR private.is_executive(auth.uid()))
WITH CHECK (uploaded_by = auth.uid() OR private.is_executive(auth.uid()));

DROP POLICY IF EXISTS "media_delete" ON public.media_files;
CREATE POLICY "media_delete" ON public.media_files
FOR DELETE TO authenticated
USING (uploaded_by = auth.uid() OR private.is_executive(auth.uid()));

DROP POLICY IF EXISTS "calendar_delete" ON public.content_calendar;
CREATE POLICY "calendar_delete" ON public.content_calendar
FOR DELETE TO authenticated
USING (created_by = auth.uid() OR private.is_executive(auth.uid()));

DROP POLICY IF EXISTS "requests_delete" ON public.service_requests;
CREATE POLICY "requests_delete" ON public.service_requests
FOR DELETE TO authenticated
USING (private.is_executive(auth.uid()) OR (requester_id = auth.uid() AND status = 'NEW'));

-- ----------------------------------------------------------------------------
-- 14. updated_at TRIGGERS FOR NEW TABLES
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['meeting_decisions', 'evaluations', 'document_folders', 'documents', 'google_drive_connections']
  LOOP
    EXECUTE format('
      DROP TRIGGER IF EXISTS trg_set_updated_at ON public.%I;
      CREATE TRIGGER trg_set_updated_at BEFORE UPDATE ON public.%I
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();', t, t);
  END LOOP;
END
$$;

-- ----------------------------------------------------------------------------
-- 15. FUNCTION PRIVILEGES
-- ----------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.get_team_performance(date, date, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_performance_trend(integer, uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_department_overview() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_workload(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.suggest_assignees(uuid, text[], timestamptz, integer, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_meeting_conflicts(uuid[], timestamptz, integer, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_at_risk_tasks(integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.global_search(text, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.run_deadline_scan(boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.open_share_link(text, boolean) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.get_team_performance(date, date, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_performance_trend(integer, uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_department_overview() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_workload(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.suggest_assignees(uuid, text[], timestamptz, integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_meeting_conflicts(uuid[], timestamptz, integer, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_at_risk_tasks(integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.global_search(text, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.run_deadline_scan(boolean) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.open_share_link(text, boolean) TO anon, authenticated;

