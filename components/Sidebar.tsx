"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

type Workspace = {
  id: string;
  name: string;
};

const navItems = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/dashboard/reports", label: "Reports" },
  { href: "/dashboard/integrations", label: "Integrations" },
  { href: "/dashboard/settings", label: "Settings" },
  { href: "/dashboard/billing", label: "Billing" },
];

export default function Sidebar() {
  const pathname = usePathname();
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState("");

  useEffect(() => {
    const loadWorkspaces = async () => {
      const { data } = await supabase.auth.getUser();
      const user = data.user;
      if (!user) return;

      const saved = localStorage.getItem("dashupp_workspace_id") ?? "";
      const { data: rows } = await supabase
        .from("workspaces")
        .select("id, name")
        .eq("owner_id", user.id)
        .order("created_at", { ascending: true });

      if (rows && rows.length > 0) {
        setWorkspaces(rows);
        const match = rows.find((w) => w.id === saved);
        setActiveWorkspaceId(match ? match.id : rows[0].id);
      }
    };

    loadWorkspaces();
  }, []);

  const linkClass = (path: string) =>
    `block px-3 py-2 rounded-lg transition-colors ${
      pathname === path
        ? "bg-[var(--accent)] text-white font-semibold"
        : "text-[var(--muted-foreground)] hover:bg-[var(--muted)] hover:text-[var(--foreground)]"
    }`;

  return (
    <div className="w-64 h-screen overflow-y-auto bg-[var(--background)] text-[var(--foreground)] border-r border-[var(--border)] p-6 flex flex-col gap-6">
      {workspaces.length > 0 && (
        <div className="flex flex-col gap-1">
          <label
            htmlFor="sidebar-workspace-select"
            className="text-[11px] uppercase tracking-wide text-gray-400"
          >
            Workspace
          </label>
          <select
            id="sidebar-workspace-select"
            value={activeWorkspaceId}
            onChange={(e) => {
              setActiveWorkspaceId(e.target.value);
              localStorage.setItem("dashupp_workspace_id", e.target.value);
            }}
            className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] text-sm"
          >
            {workspaces.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
        </div>
      )}

      <nav className="space-y-2">
        {navItems.map(({ href, label }) => (
          <Link key={href} href={href} className={linkClass(href)}>
            {label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
