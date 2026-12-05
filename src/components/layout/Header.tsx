"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LogOut, Menu, Moon, Sun, TrendingUp, Settings as SettingsIcon } from "lucide-react";
import { useTheme } from "@/components/layout/ThemeProvider";
import { GlobalSearch } from "@/components/layout/GlobalSearch";
import { NotificationCenter } from "@/components/notifications/NotificationCenter";
import { Avatar } from "@/components/ui/Avatar";
import { ROLE_LABELS, isManager } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/client";
import type { Profile } from "@/lib/database.types";

export function Header({ profile, onMenu }: { profile: Profile; onMenu: () => void }) {
  const { theme, toggle } = useTheme();
  const router = useRouter();
  const [menu, setMenu] = useState(false);

  async function logout() {
    await createClient().auth.signOut();
    router.push("/login");
    router.refresh();
  }
  return (
    <header className="flex h-14 items-center justify-between border-b border-border-subtle bg-surface px-4">
      <div className="flex items-center gap-3">
        <button onClick={onMenu} className="text-text-secondary md:hidden" aria-label="Open menu"><Menu className="h-5 w-5" /></button>
        <GlobalSearch canSearchPeople={isManager(profile.role)} />
      </div>
      <div className="flex items-center gap-1.5">
        <button onClick={toggle} aria-label="Switch theme" className="flex h-9 w-9 items-center justify-center rounded-sm text-text-secondary hover:bg-surface-2 hover:text-text-primary">
          {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>
        <NotificationCenter profileId={profile.id} />
        <div className="relative ml-1">
          <button onClick={() => setMenu((o) => !o)} className="flex items-center gap-2 rounded-sm px-2 py-1 hover:bg-surface-2">
            <Avatar name={profile.display_name} src={profile.avatar_url} size={28} />
            <div className="hidden text-left leading-tight sm:block">
              <p className="text-xs font-medium text-text-primary">{profile.display_name}</p>
              <p className="text-[10px] text-text-muted">{ROLE_LABELS[profile.role]}</p>
            </div>
          </button>
          {menu && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setMenu(false)} />
              <div className="absolute right-0 z-50 mt-2 w-48 rounded-md border border-border-strong bg-surface py-1 shadow-2xl">
                {!isManager(profile.role) && (
                  <Link href={`/employees/${profile.id}`} onClick={() => setMenu(false)} className="flex items-center gap-2 px-3 py-2 text-xs hover:bg-surface-2"><TrendingUp className="h-3.5 w-3.5" /> My Productivity</Link>
                )}
                <Link href="/settings" onClick={() => setMenu(false)} className="flex items-center gap-2 px-3 py-2 text-xs hover:bg-surface-2"><SettingsIcon className="h-3.5 w-3.5" /> Settings</Link>
                <button onClick={logout} className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-status-critical hover:bg-surface-2"><LogOut className="h-3.5 w-3.5" /> Log out</button>
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
