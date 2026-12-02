import "server-only";
import { strToU8, zipSync } from "fflate";
import { isExecutiveRole, type AuthenticatedUserContext } from "@/lib/auth/rbac";
import { getDepartmentOverview, getEvaluations, getPerformanceTrend, getTeamPerformance, getWorkload } from "@/lib/data/performance";
import { getTasks } from "@/lib/data/tasks";
import { getMeetingDetail } from "@/lib/data/meetings";
import { getActivity, getProfileDetail } from "@/lib/data/people";
import { buildInsights, totals } from "@/lib/insights";
import { ATTENDEE_STATUS_META, DECISION_STATUS_META, formatShortDate, priorityMeta, statusMeta } from "@/lib/labels";
import { activityText } from "@/lib/activity-labels";
import { ReportPdf, toCsv } from "@/lib/reports/pdf";

export type ReportScope = "team" | "department" | "user" | "meeting";

export interface ReportRequest {
  scope: ReportScope;
  id?: string | null;
  start: string;
  end: string;
}

export interface ReportFile {
  name: string;
  pdf: Uint8Array;
  attachments: Record<string, string>;
}

export class ReportAccessError extends Error {}

const pct = (v: number | null | undefined) => (v === null || v === undefined ? "-" : `${Math.round(v)} %`);
const n = (v: number | null | undefined) => (v === null || v === undefined ? "-" : String(Math.round(v * 10) / 10));
const slug = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase();

export async function buildReport(ctx: AuthenticatedUserContext, req: ReportRequest): Promise<ReportFile> {
  const executive = isExecutiveRole(ctx.profile.role);
  const leader = executive || ctx.managedDepartmentIds.length > 0;

  if (req.scope === "meeting") return meetingReport(ctx, req.id as string);
  if (req.scope === "user") {
    const target = req.id || ctx.profile.id;
    return userReport(target, req);
  }
  if (!leader) throw new ReportAccessError("Rapport réservé aux responsables.");
  if (req.scope === "department" && req.id && !executive && !ctx.managedDepartmentIds.includes(req.id)) {
    throw new ReportAccessError("Ce département n'est pas dans votre périmètre.");
  }
  return teamReport(req.scope === "department" ? req.id ?? null : null, req);
}

async function teamReport(departmentId: string | null, req: ReportRequest): Promise<ReportFile> {
  const [members, overview, trend, workload, tasks, evaluations, activity] = await Promise.all([
    getTeamPerformance(req.start, req.end, departmentId),
    getDepartmentOverview(),
    getPerformanceTrend(8, departmentId),
    getWorkload(departmentId),
    getTasks(departmentId ? { departmentId } : undefined),
    getEvaluations({ departmentId: departmentId ?? undefined, limit: 100 }),
    getActivity({ departmentId: departmentId ?? undefined, from: req.start, limit: 500 }),
  ]);
  const dept = departmentId ? overview.find((d) => d.department_id === departmentId) : null;
  const title = dept ? `Rapport du département ${dept.name}` : "Rapport de performance de l'équipe Digital";
  const t = totals(members);
  const pdf = await ReportPdf.create(title, `Période du ${formatShortDate(req.start)} au ${formatShortDate(req.end)}`);

  pdf.kpis([
    { label: "Tâches terminées", value: String(t.completed) },
    { label: "Points (complexité)", value: n(t.points) },
    { label: "Respect des délais", value: pct(t.onTimeRate) },
    { label: "Score moyen", value: n(t.avgScore) },
    { label: "Tâches en retard", value: String(t.overdue) },
  ]);

  pdf.heading("Évolution hebdomadaire");
  pdf.barChart(
    trend.map((p) => ({ label: formatShortDate(p.week_start), value: p.points, secondary: p.completed })),
    { legend: ["Points produits", "Tâches terminées"] }
  );

  if (!dept && overview.length) {
    pdf.heading("Progression des départements");
    pdf.table(
      [
        { header: "Département", width: 0.24 },
        { header: "Chef", width: 0.2 },
        { header: "Actives", width: 0.1, align: "right" },
        { header: "Terminées 30 j", width: 0.13, align: "right" },
        { header: "En retard", width: 0.1, align: "right" },
        { header: "À l'heure", width: 0.11, align: "right" },
        { header: "Progression", width: 0.12, align: "right" },
      ],
      overview.map((d) => [d.name, d.coordinator_name ?? "-", String(d.active_tasks), String(d.completed_30d), String(d.overdue_tasks), pct(d.on_time_rate_30d), pct(d.progress)])
    );
  }

  pdf.heading("Indicateurs individuels");
  pdf.paragraph("Score /100 : production pondérée par la complexité 35 %, délais 25 %, qualité 20 %, taux de réalisation 10 %, participation 10 %.", { size: 8.5 });
  pdf.table(
    [
      { header: "Collaborateur", width: 0.24 },
      { header: "Département", width: 0.15 },
      { header: "Terminées", width: 0.1, align: "right" },
      { header: "Points", width: 0.09, align: "right" },
      { header: "Délais", width: 0.1, align: "right" },
      { header: "Qualité", width: 0.1, align: "right" },
      { header: "Retards", width: 0.09, align: "right" },
      { header: "Score", width: 0.13, align: "right" },
    ],
    members.map((m) => [m.full_name, m.department_name ?? "-", `${m.tasks_completed}/${m.tasks_assigned}`, n(m.completed_points), pct(m.on_time_rate), pct(m.first_pass_rate), String(m.overdue_open), m.score === null ? "-" : `${Math.round(m.score)}/100`])
  );

  const insights = buildInsights(members, workload);
  if (insights.length) {
    pdf.heading("Points forts, difficultés et recommandations");
    pdf.bullets(insights.map((i) => `${i.kind === "strength" ? "Point fort" : i.kind === "difficulty" ? "Difficulté" : "Recommandation"} (${i.scope}) : ${i.text}`));
  }

  const overdue = tasks.filter((x) => x.deadline && new Date(x.deadline) < new Date() && ["BACKLOG", "TODO", "IN_PROGRESS", "REVISION_REQUIRED"].includes(x.status));
  if (overdue.length) {
    pdf.heading(`Tâches en retard (${overdue.length})`);
    pdf.table(
      [
        { header: "Tâche", width: 0.42 },
        { header: "Département", width: 0.16 },
        { header: "Assignés", width: 0.24 },
        { header: "Deadline", width: 0.18 },
      ],
      overdue.map((x) => [x.title, x.department_name, x.assignees.map((a) => a.full_name).join(", ") || "-", formatShortDate(x.deadline, true)])
    );
  }

  const bytes = await pdf.bytes();
  const name = dept ? `rapport-${slug(dept.name)}-${req.start}` : `rapport-equipe-${req.start}`;
  return {
    name,
    pdf: bytes,
    attachments: {
      "performance.csv": toCsv(
        ["Collaborateur", "Département", "Tâches attribuées", "Tâches terminées", "Points", "À l'heure %", "1er passage %", "En retard", "Présence réunions %", "Projets", "Score"],
        members.map((m) => [m.full_name, m.department_name, m.tasks_assigned, m.tasks_completed, m.completed_points, m.on_time_rate, m.first_pass_rate, m.overdue_open, m.attendance_rate, m.projects_contributed, m.score])
      ),
      "taches.csv": toCsv(
        ["Titre", "Département", "Projet", "Statut", "Priorité", "Complexité", "Charge (h)", "Avancement %", "Deadline", "Terminée le", "Assignés"],
        tasks.map((x) => [x.title, x.department_name, x.project_title, statusMeta(x.status).label, priorityMeta(x.priority).label, x.complexity, x.estimated_hours, x.progress, x.deadline, x.completed_at, x.assignees.map((a) => a.full_name).join(", ")])
      ),
      "evaluations.csv": toCsv(
        ["Collaborateur", "Type", "Début", "Fin", "Qualité", "Collaboration", "Autonomie", "Score objectif", "Score final", "Évaluateur"],
        evaluations.map((e) => [e.user_name, e.period_type, e.period_start, e.period_end, e.quality_score, e.collaboration_score, e.autonomy_score, e.objective_score, e.final_score, e.evaluator_name])
      ),
      "journal-activite.csv": toCsv(
        ["Date", "Auteur", "Opération", "Élément", "Détail"],
        activity.rows.map((a) => {
          const txt = activityText(a.action, a.details);
          return [a.created_at, a.actor_name, txt.verb, txt.target, txt.extra];
        })
      ),
    },
  };
}

async function userReport(userId: string, req: ReportRequest): Promise<ReportFile> {
  const [person, team, trend, tasks, evaluations] = await Promise.all([
    getProfileDetail(userId),
    getTeamPerformance(req.start, req.end),
    getPerformanceTrend(8, null, userId),
    getTasks({ assigneeId: userId }),
    getEvaluations({ userId, limit: 20 }),
  ]);
  const me = team.find((m) => m.user_id === userId);
  if (!person || !me) throw new ReportAccessError("Statistiques non accessibles pour ce collaborateur.");

  const pdf = await ReportPdf.create(`Bilan individuel — ${person.full_name}`, `${person.job_title ?? ""} · du ${formatShortDate(req.start)} au ${formatShortDate(req.end)}`);
  pdf.kpis([
    { label: "Tâches terminées", value: `${me.tasks_completed}/${me.tasks_assigned}` },
    { label: "Points", value: n(me.completed_points) },
    { label: "Délais respectés", value: pct(me.on_time_rate) },
    { label: "Qualité (1er passage)", value: pct(me.first_pass_rate) },
    { label: "Score", value: me.score === null ? "-" : `${Math.round(me.score)}/100` },
  ]);
  pdf.heading("Production hebdomadaire");
  pdf.barChart(trend.map((p) => ({ label: formatShortDate(p.week_start), value: p.points, secondary: p.completed })), { legend: ["Points", "Tâches terminées"] });
  pdf.heading("Tâches");
  pdf.table(
    [
      { header: "Tâche", width: 0.46 },
      { header: "Statut", width: 0.18 },
      { header: "Priorité", width: 0.12 },
      { header: "Deadline", width: 0.24 },
    ],
    tasks.map((x) => [x.title, statusMeta(x.status).label, priorityMeta(x.priority).label, formatShortDate(x.deadline, true)])
  );
  if (evaluations.length) {
    pdf.heading("Évaluations");
    for (const e of evaluations.slice(0, 6)) {
      pdf.paragraph(`${e.period_type === "WEEKLY" ? "Hebdomadaire" : "Mensuelle"} du ${formatShortDate(e.period_start)} au ${formatShortDate(e.period_end)} — score ${n(e.final_score)}/100`, { bold: true });
      if (e.strengths) pdf.paragraph(`Points forts : ${e.strengths}`);
      if (e.improvements) pdf.paragraph(`Axes d'amélioration : ${e.improvements}`);
    }
  }
  return {
    name: `bilan-${slug(person.full_name)}-${req.start}`,
    pdf: await pdf.bytes(),
    attachments: {
      "taches.csv": toCsv(
        ["Titre", "Statut", "Priorité", "Complexité", "Deadline", "Terminée le"],
        tasks.map((x) => [x.title, statusMeta(x.status).label, priorityMeta(x.priority).label, x.complexity, x.deadline, x.completed_at])
      ),
    },
  };
}

async function meetingReport(ctx: AuthenticatedUserContext, id: string): Promise<ReportFile> {
  const detail = await getMeetingDetail(id, ctx.profile.id);
  if (!detail) throw new ReportAccessError("Réunion introuvable ou accès refusé.");
  const { meeting, attendees, minutes, decisions } = detail;
  const pdf = await ReportPdf.create(`Procès-verbal — ${meeting.title}`, `${meeting.department_name ?? "Réunion générale"} · ${formatShortDate(meeting.scheduled_at, true)} · ${meeting.duration_min} min`);
  pdf.keyValues([
    ["Lieu", meeting.location ?? "-"],
    ["Organisateur", meeting.creator_name ?? "-"],
    ["Participants", String(attendees.length)],
    ["Présents", String(attendees.filter((a) => a.status === "ATTENDED").length)],
  ]);
  if (meeting.objectives) {
    pdf.heading("Objectifs");
    pdf.paragraph(meeting.objectives);
  }
  if (meeting.agenda.length) {
    pdf.heading("Ordre du jour");
    pdf.bullets(meeting.agenda);
  }
  pdf.heading("Participants");
  pdf.table(
    [
      { header: "Nom", width: 0.4 },
      { header: "Fonction", width: 0.35 },
      { header: "Présence", width: 0.25 },
    ],
    attendees.map((a) => [a.full_name, a.job_title ?? "-", ATTENDEE_STATUS_META[a.status]?.label ?? a.status])
  );
  pdf.heading("Compte rendu");
  pdf.paragraph(minutes?.content || "Compte rendu non publié.");
  pdf.heading("Décisions");
  if (decisions.length) {
    pdf.table(
      [
        { header: "Décision", width: 0.46 },
        { header: "Responsable", width: 0.2 },
        { header: "Échéance", width: 0.14 },
        { header: "Statut", width: 0.2 },
      ],
      decisions.map((d) => [d.content, d.responsible_name ?? "-", d.due_date ? formatShortDate(d.due_date) : "-", DECISION_STATUS_META[d.status]?.label ?? d.status])
    );
  } else pdf.paragraph("Aucune décision enregistrée.");

  return {
    name: `pv-${slug(meeting.title)}-${meeting.scheduled_at.slice(0, 10)}`,
    pdf: await pdf.bytes(),
    attachments: {
      "decisions.csv": toCsv(["Décision", "Responsable", "Échéance", "Statut", "Tâche liée"], decisions.map((d) => [d.content, d.responsible_name, d.due_date, d.status, d.task_title])),
      "presences.csv": toCsv(["Nom", "Fonction", "Présence"], attendees.map((a) => [a.full_name, a.job_title, a.status])),
    },
  };
}

export function zipReport(file: ReportFile): Uint8Array {
  const entries: Record<string, Uint8Array> = { [`${file.name}.pdf`]: file.pdf };
  for (const [name, content] of Object.entries(file.attachments)) entries[name] = strToU8(content);
  entries["LISEZMOI.txt"] = strToU8(
    "Export UEC Digital Manager\r\n\r\n- Le PDF contient le rapport mis en forme.\r\n- Les fichiers CSV (séparateur « ; », UTF-8) s'ouvrent directement dans Excel ou Google Sheets.\r\n"
  );
  return zipSync(entries, { level: 6 });
}
