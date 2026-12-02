"use client";

import Link from "next/link";
import React, { useState } from "react";
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Building2, Users, FolderKanban, CheckSquare, Shield, Plus, Edit2 } from "lucide-react";
import type { DepartmentWithStats } from "@/lib/data/departments";
import type { MemberListItem } from "@/lib/data/members";
import type { UserRole } from "@/lib/auth/rbac";
import { DepartmentModal } from "./department-modal";

interface DepartmentsViewProps {
  departments: DepartmentWithStats[];
  members?: MemberListItem[];
  userRole: UserRole;
}

export function DepartmentsView({ departments, members = [], userRole }: DepartmentsViewProps) {
  const [filterActive, setFilterActive] = useState<"ALL" | "ACTIVE" | "INACTIVE">("ALL");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedDept, setSelectedDept] = useState<DepartmentWithStats | null>(null);

  const isSuperAdmin = userRole === "SUPER_ADMIN";

  const filtered = departments.filter((d) => {
    if (filterActive === "ACTIVE") return d.is_active;
    if (filterActive === "INACTIVE") return !d.is_active;
    return true;
  });

  const handleOpenCreate = () => {
    setSelectedDept(null);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (dept: DepartmentWithStats) => {
    setSelectedDept(dept);
    setIsModalOpen(true);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight flex items-center gap-2">
            <Building2 size={24} className="text-uec-red" />
            <span>Pôles Spécialisés du Département Digital</span>
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Organisation matricielle officielle — Données synchronisées en temps réel avec la base PostgreSQL ({departments.length} pôles répertoriés).
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center bg-uec-surface border border-uec-border p-1 rounded-lg">
            {(["ALL", "ACTIVE", "INACTIVE"] as const).map((mode) => (
              <button
                key={mode}
                onClick={() => setFilterActive(mode)}
                className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors ${
                  filterActive === mode ? "bg-uec-red text-on-accent" : "text-slate-400 hover:text-white"
                }`}
              >
                {mode === "ALL" ? "Tous" : mode === "ACTIVE" ? "Actifs" : "Inactifs"}
              </button>
            ))}
          </div>

          {isSuperAdmin && (
            <Button
              onClick={handleOpenCreate}
              variant="primary"
              size="sm"
              className="flex items-center gap-1.5 bg-uec-red hover:bg-uec-red/90 text-on-accent"
            >
              <Plus size={14} />
              <span>Nouveau Pôle</span>
            </Button>
          )}
        </div>
      </div>

      {filtered.length === 0 ? (
        <Card className="p-12 text-center text-slate-400 space-y-3">
          <Building2 size={40} className="mx-auto text-slate-600" />
          <h3 className="text-base font-bold text-white">Aucun département trouvé</h3>
          <p className="text-xs text-slate-400 max-w-sm mx-auto">
            Aucun pôle de compétences ne correspond à ce filtre dans la base de données.
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((dept) => (
            <Card key={dept.id} className="hover:border-slate-700 transition-all flex flex-col justify-between">
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between w-full">
                  <Badge
                    style={{
                      backgroundColor: `${dept.color}20`,
                      borderColor: `${dept.color}60`,
                      color: dept.color,
                    }}
                    size="sm"
                  >
                    {dept.code}
                  </Badge>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-slate-400 flex items-center gap-1">
                      <Shield size={12} className="text-uec-cyan" />
                      <span>{dept.coordinator_name}</span>
                    </span>
                    {isSuperAdmin && (
                      <button
                        onClick={() => handleOpenEdit(dept)}
                        title="Modifier ce pôle"
                        className="text-slate-400 hover:text-white transition-colors p-1 rounded hover:bg-slate-800"
                      >
                        <Edit2 size={13} />
                      </button>
                    )}
                  </div>
                </div>
                <CardTitle className="text-base text-white mt-2">
                  <Link href={`/dashboard/departments/${dept.id}`} className="hover:text-uec-red transition-colors">
                    {dept.name}
                  </Link>
                </CardTitle>
                <CardDescription className="text-slate-400 line-clamp-2 mt-1">
                  {dept.description || "Pôle de production et de gouvernance digitale."}
                </CardDescription>
              </CardHeader>

              <CardContent className="pt-2">
                <div className="grid grid-cols-3 gap-2 p-3 rounded-lg bg-uec-elevated border border-uec-borderLight text-xs">
                  <div className="flex flex-col items-center text-center">
                    <div className="flex items-center gap-1 text-slate-400 text-[10px]">
                      <Users size={12} className="text-uec-blue" />
                      <span>Membres</span>
                    </div>
                    <span className="font-bold text-white text-sm mt-0.5">{dept.member_count}</span>
                  </div>

                  <div className="flex flex-col items-center text-center border-x border-uec-borderLight/60">
                    <div className="flex items-center gap-1 text-slate-400 text-[10px]">
                      <FolderKanban size={12} className="text-uec-red" />
                      <span>Projets</span>
                    </div>
                    <span className="font-bold text-white text-sm mt-0.5">{dept.project_count}</span>
                  </div>

                  <div className="flex flex-col items-center text-center">
                    <div className="flex items-center gap-1 text-slate-400 text-[10px]">
                      <CheckSquare size={12} className="text-uec-cyan" />
                      <span>Tâches</span>
                    </div>
                    <span className="font-bold text-white text-sm mt-0.5">{dept.active_task_count}</span>
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between text-[11px] text-slate-400">
                  <span className="flex items-center gap-1.5">
                    <span
                      className={`h-2 w-2 rounded-full ${dept.is_active ? "bg-emerald-400" : "bg-slate-500"}`}
                    />
                    <span>{dept.is_active ? "Opérationnel" : "En pause"}</span>
                  </span>
                  <Link
                    href={`/dashboard/departments/${dept.id}`}
                    className="text-[11px] font-semibold text-uec-cyan hover:underline"
                  >
                    Ouvrir l&apos;espace →
                  </Link>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {isSuperAdmin && (
        <DepartmentModal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          department={selectedDept}
          members={members}
        />
      )}
    </div>
  );
}
