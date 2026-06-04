import React, { useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  House,
  ListChecks,
  GitBranch,
  Users,
  FileText,
  CalendarBlank,
  Bell,
  CircleNotch,
  MagnifyingGlass,
  PaperPlaneTilt,
} from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";

const NAV = [
  { to: "/", label: "Übersicht", icon: House, end: true, id: "dashboard" },
  { to: "/aufgaben", label: "Aufgaben", icon: ListChecks, id: "tasks" },
  { to: "/kommunikation", label: "Kommunikation", icon: PaperPlaneTilt, id: "communications" },
  { to: "/regeln", label: "Regeln", icon: GitBranch, id: "rules" },
  { to: "/kontakte", label: "Kontakte", icon: Users, id: "contacts" },
  { to: "/dokumente", label: "Dokumente", icon: FileText, id: "documents" },
  { to: "/kalender", label: "Kalender", icon: CalendarBlank, id: "calendar" },
];

export default function Layout() {
  const location = useLocation();
  const navigate = useNavigate();
  const [searchQ, setSearchQ] = useState("");
  const { data: notif } = useQuery({
    queryKey: ["notifications-unread"],
    queryFn: async () => (await api.get("/notifications", { params: { unread_only: true } })).data,
    refetchInterval: 15000,
  });
  const unread = notif?.length || 0;

  const currentLabel =
    NAV.find((n) => (n.end ? location.pathname === n.to : location.pathname.startsWith(n.to)))?.label || "";

  return (
    <div className="min-h-screen flex bg-[var(--bg)] text-[var(--text-1)]">
      {/* Sidebar */}
      <aside className="w-64 shrink-0 border-r border-[var(--border)] bg-white flex flex-col" data-testid="sidebar">
        <div className="px-6 py-7 border-b border-[var(--border)]">
          <div className="flex items-center gap-3">
            <div className="w-6 h-6 bg-[var(--primary)]" />
            <span className="font-display font-black text-2xl tracking-tight" data-testid="brand-name">
              KLARHEIT
            </span>
          </div>
          <div className="label-meta mt-2">Action Flow Manager</div>
        </div>

        <nav className="flex-1 py-4">
          {NAV.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                data-testid={`nav-${item.id}`}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-6 py-3 border-l-2 transition-colors text-sm ${
                    isActive
                      ? "border-[var(--primary)] bg-neutral-50 text-black font-medium"
                      : "border-transparent text-neutral-600 hover:bg-neutral-50 hover:text-black"
                  }`
                }
              >
                <Icon size={18} weight="regular" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="px-6 py-4 border-t border-[var(--border)]">
          <div className="label-meta">Version 0.1 · Single-User</div>
        </div>
      </aside>

      {/* Main */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 border-b border-[var(--border)] bg-white flex items-center justify-between px-8" data-testid="topbar">
          <div className="flex items-center gap-4">
            <span className="label-meta">Bereich</span>
            <span className="font-display font-bold text-xl" data-testid="topbar-title">{currentLabel}</span>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const q = searchQ.trim();
              if (q) navigate(`/suche?q=${encodeURIComponent(q)}`);
            }}
            className="flex-1 max-w-md mx-8 flex items-center border border-[var(--border)] bg-[var(--bg)] hover:border-neutral-400 focus-within:border-black transition-colors"
            data-testid="global-search"
          >
            <MagnifyingGlass size={14} className="ml-3 text-neutral-500" />
            <input
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder="Suche Aufgaben, Dokumente, Kontakte, Regeln…"
              className="flex-1 px-3 py-2 bg-transparent text-sm outline-none"
              data-testid="global-search-input"
            />
            <span className="label-meta pr-3">⏎</span>
          </form>
          <div className="flex items-center gap-6">
            <NavLink
              to="/benachrichtigungen"
              className="relative flex items-center gap-2 text-neutral-600 hover:text-black"
              data-testid="nav-notifications"
            >
              <Bell size={20} />
              {unread > 0 && (
                <span
                  className="absolute -top-1 -right-2 min-w-[18px] h-[18px] px-1 bg-[var(--danger)] text-white text-[10px] font-bold flex items-center justify-center font-mono-ui"
                  data-testid="notif-badge"
                >
                  {unread}
                </span>
              )}
            </NavLink>
            <div className="flex items-center gap-2 label-meta">
              <span className="w-1.5 h-1.5 bg-[var(--success)] pulse-dot" />
              <span>System aktiv</span>
            </div>
          </div>
        </header>

        <main className="flex-1 overflow-auto" data-testid="main-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

export const Loading = () => (
  <div className="flex items-center gap-2 text-neutral-500 p-8" data-testid="loading">
    <CircleNotch size={16} className="animate-spin" />
    <span className="label-meta">Lade Daten…</span>
  </div>
);
