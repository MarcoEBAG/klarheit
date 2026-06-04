import React from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ArrowUpRight, Warning, Clock, CheckCircle, Lightning, Plus } from "@phosphor-icons/react";
import { api, fmtDate, fmtDateTime, isOverdue, PRIO_LABELS } from "@/lib/api";
import { Loading } from "@/components/Layout";

const StatCell = ({ label, value, accent, testid }) => (
  <div className="flex-1 border-r border-[var(--border)] last:border-r-0 p-6" data-testid={testid}>
    <div className="label-meta mb-3">{label}</div>
    <div
      className={`font-display font-black text-5xl tracking-tighter ${
        accent === "danger" ? "text-[var(--danger)]" : accent === "primary" ? "text-[var(--primary)]" : "text-black"
      }`}
    >
      {value}
    </div>
  </div>
);

const PrioPill = ({ p }) => {
  const map = {
    critical: "bg-[var(--danger)] text-white",
    high: "bg-black text-white",
    normal: "border border-neutral-300 text-neutral-700",
    low: "border border-neutral-200 text-neutral-500",
  };
  return (
    <span className={`label-meta px-2 py-0.5 ${map[p] || map.normal}`}>
      {PRIO_LABELS[p] || p}
    </span>
  );
};

export default function Dashboard() {
  const { data, isLoading } = useQuery({
    queryKey: ["dashboard-stats"],
    queryFn: async () => (await api.get("/dashboard/stats")).data,
    refetchInterval: 20000,
  });

  if (isLoading || !data) return <Loading />;

  const totalActive = data.tasks.open + data.tasks.in_progress;

  return (
    <div className="p-8 space-y-8 slide-in-up" data-testid="dashboard-page">
      {/* Header */}
      <div className="flex items-end justify-between">
        <div>
          <div className="label-meta mb-2">{new Date().toLocaleDateString("de-DE", { weekday: "long", day: "2-digit", month: "long", year: "numeric" })}</div>
          <h1 className="font-display font-black text-6xl tracking-tighter leading-none" data-testid="dashboard-title">
            Übersicht.
          </h1>
          <p className="mt-3 text-neutral-600 max-w-xl">
            Alle laufenden Vorgänge, Auslöser und anstehenden Aktionen auf einen Blick. Nichts mehr vergessen.
          </p>
        </div>
        <div className="flex gap-3">
          <Link
            to="/aufgaben"
            className="px-5 py-3 border border-neutral-300 text-sm hover:bg-neutral-100 inline-flex items-center gap-2"
            data-testid="dashboard-tasks-cta"
          >
            <Plus size={14} /> Aufgabe
          </Link>
          <Link
            to="/dokumente"
            className="px-5 py-3 bg-[var(--primary)] text-white text-sm hover:bg-[var(--primary-hover)] inline-flex items-center gap-2"
            data-testid="dashboard-doc-cta"
          >
            <Lightning size={14} weight="fill" /> Dokument auslösen
          </Link>
        </div>
      </div>

      {/* Stat Row */}
      <div className="flex flex-wrap bg-white border border-[var(--border)]" data-testid="dashboard-stats">
        <StatCell testid="stat-overdue" label="Überfällig" value={data.tasks.overdue} accent={data.tasks.overdue > 0 ? "danger" : undefined} />
        <StatCell testid="stat-open" label="Offen" value={data.tasks.open} />
        <StatCell testid="stat-progress" label="In Arbeit" value={data.tasks.in_progress} accent="primary" />
        <StatCell testid="stat-awaiting" label="Wartet auf Antwort" value={data.awaiting_responses ?? 0} accent={data.awaiting_responses > 0 ? "primary" : undefined} />
        <StatCell testid="stat-done" label="Erledigt" value={data.tasks.done} />
        <StatCell testid="stat-rules" label="Aktive Regeln" value={data.rules} />
        <StatCell testid="stat-docs" label="Dokumente" value={data.documents} />
      </div>

      {/* Two columns */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Overdue */}
        <section className="bg-white border border-[var(--border)]" data-testid="overdue-section">
          <header className="flex items-center justify-between px-6 py-4 border-b border-[var(--border)]">
            <div className="flex items-center gap-2">
              <Warning size={16} weight="fill" className="text-[var(--danger)]" />
              <h2 className="font-display font-bold text-lg">Überfällig</h2>
            </div>
            <span className="label-meta">{data.overdue_tasks.length} Einträge</span>
          </header>
          {data.overdue_tasks.length === 0 ? (
            <div className="p-8 text-center label-meta">Nichts überfällig — gute Arbeit.</div>
          ) : (
            <ul>
              {data.overdue_tasks.map((t) => (
                <li key={t.id} className="px-6 py-4 border-b border-[var(--border)] last:border-b-0 row-hover" data-testid={`overdue-${t.id}`}>
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="font-medium truncate">{t.title}</div>
                      <div className="flex items-center gap-3 mt-1">
                        <span className="label-meta text-[var(--danger)]">Fällig: {fmtDate(t.due_date)}</span>
                        <PrioPill p={t.priority} />
                      </div>
                    </div>
                    <Link to="/aufgaben" className="text-neutral-400 hover:text-black"><ArrowUpRight size={18} /></Link>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Upcoming */}
        <section className="bg-white border border-[var(--border)]" data-testid="upcoming-section">
          <header className="flex items-center justify-between px-6 py-4 border-b border-[var(--border)]">
            <div className="flex items-center gap-2">
              <Clock size={16} className="text-[var(--primary)]" />
              <h2 className="font-display font-bold text-lg">Anstehend</h2>
            </div>
            <span className="label-meta">{data.upcoming_tasks.length} Einträge</span>
          </header>
          {data.upcoming_tasks.length === 0 ? (
            <div className="p-8 text-center label-meta">Keine anstehenden Aufgaben.</div>
          ) : (
            <ul>
              {data.upcoming_tasks.map((t) => (
                <li key={t.id} className="px-6 py-4 border-b border-[var(--border)] last:border-b-0 row-hover" data-testid={`upcoming-${t.id}`}>
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="font-medium truncate">{t.title}</div>
                      <div className="flex items-center gap-3 mt-1">
                        <span className="label-meta">Fällig: {fmtDate(t.due_date)}</span>
                        <PrioPill p={t.priority} />
                      </div>
                    </div>
                    <Link to="/aufgaben" className="text-neutral-400 hover:text-black"><ArrowUpRight size={18} /></Link>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Activity Feed */}
      <section className="bg-white border border-[var(--border)]" data-testid="activity-section">
        <header className="flex items-center justify-between px-6 py-4 border-b border-[var(--border)]">
          <div className="flex items-center gap-2">
            <Lightning size={16} weight="fill" className="text-[var(--primary)]" />
            <h2 className="font-display font-bold text-lg">Aktivitäts-Feed</h2>
          </div>
          <span className="label-meta">Letzte ausgelöste Ereignisse</span>
        </header>
        {data.recent_events.length === 0 ? (
          <div className="p-8 text-center">
            <div className="label-meta mb-2">Noch keine Ereignisse</div>
            <p className="text-sm text-neutral-500">
              Lade ein Dokument hoch oder erstelle eine Regel, um automatische Aktionen auszulösen.
            </p>
          </div>
        ) : (
          <ul>
            {data.recent_events.map((e) => (
              <li key={e.id} className="px-6 py-4 border-b border-[var(--border)] last:border-b-0" data-testid={`event-${e.id}`}>
                <div className="flex items-start gap-4">
                  <div className="w-2 h-2 bg-[var(--primary)] mt-2" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-3">
                      <span className="font-mono-ui text-xs uppercase tracking-wider">{e.type}</span>
                      <span className="label-meta">{fmtDateTime(e.created_at)}</span>
                    </div>
                    <div className="text-sm mt-1 text-neutral-700">{e.description || "—"}</div>
                    <div className="label-meta mt-1">
                      {e.triggered_rules.length} Regel(n) ausgelöst · {e.created_tasks.length} Aufgabe(n) erzeugt
                    </div>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="label-meta pt-4">
        Schnellzugriff: <span className="text-black">{totalActive}</span> aktive Vorgänge im System.
      </div>
    </div>
  );
}
