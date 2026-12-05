import Link from "next/link";
import type { Profile } from "@/lib/database.types";
import { ROLE_LABELS } from "@/lib/permissions";
import { Avatar } from "@/components/ui/Avatar";
import { cn } from "@/lib/utils";

const STATUS = { active: "bg-status-success/10 text-status-success", inactive: "bg-surface-2 text-text-muted", suspended: "bg-status-critical/10 text-status-critical" };

export function EmployeeCard({ profile, deptName }: { profile: Profile; deptName?: string }) {
  return (
    <Link href={`/employees/${profile.id}`} prefetch={false} className="block rounded-md border border-border-subtle bg-surface p-4 hover:border-border-strong">
      <div className="flex items-center gap-3">
        <Avatar name={profile.display_name} src={profile.avatar_url} size={40} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{profile.display_name}</p>
          <p className="truncate text-[11px] text-text-muted">{ROLE_LABELS[profile.role]}{deptName ? ` · ${deptName}` : ""}</p>
        </div>
        <span className={cn("rounded-sm px-1.5 py-0.5 text-[10px] font-medium capitalize", STATUS[profile.status])}>{profile.status}</span>
      </div>
      {profile.employee_id && <p className="mt-2 font-mono text-[10px] text-text-muted">ID: {profile.employee_id}</p>}
    </Link>
  );
}
