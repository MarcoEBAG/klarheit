import React from "react";
import { useSearchParams, Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { MagnifyingGlass, ListChecks, FileText, Users, GitBranch, PaperPlaneTilt } from "@phosphor-icons/react";
import { api, fmtDate, fmtDateTime, PRIO_LABELS } from "@/lib/api";
import { Loading } from "@/components/Layout";

const SectionHeader = ({ icon: Icon, label, count, testid }) => (
  <div className="px-6 py-3 border-b border-[var(--border)] flex items-center justify-between" data-testid={testid}>
    <div className="flex items-center gap-2">
      <Icon size={16} />
      <h2 className="font-display font-bold text-lg">{label}</h2>
    </div>
    <span className="label-meta">{count} Treffer</span>
  </div>
);

export default function Search() {
  const [params] = useSearchParams();
  const q = params.get("q") || "";

  const { data, isLoading } = useQuery({
    queryKey: ["search", q],
    queryFn: async () => (await api.get("/search", { params: { q } })).data,
    enabled: q.length > 0,
  });

  if (!q) {
    return (
      <div className="p-8" data-testid="search-page">
        <h1 className="font-display font-black text-5xl tracking-tighter">Suche.</h1>
        <p className="mt-2 text-neutral-600 text-sm">Gib oben einen Suchbegriff ein.</p>
      </div>
    );
  }

  if (isLoading) return <Loading />;

  const total = (data?.tasks?.length || 0) + (data?.documents?.length || 0) + (data?.contacts?.length || 0) + (data?.rules?.length || 0) + (data?.communications?.length || 0);

  return (
    <div className="p-8 space-y-6 slide-in-up" data-testid="search-page">
      <div>
        <div className="label-meta mb-2">{total} Treffer für</div>
        <h1 className="font-display font-black text-5xl tracking-tighter flex items-center gap-3">
          <MagnifyingGlass size={36} />
          <span className="font-mono-ui text-3xl">"{q}"</span>
        </h1>
      </div>

      {total === 0 && (
        <div className="bg-white border border-[var(--border)] p-12 text-center label-meta">
          Keine Treffer.
        </div>
      )}

      {data?.tasks?.length > 0 && (
        <section className="bg-white border border-[var(--border)]">
          <SectionHeader icon={ListChecks} label="Aufgaben" count={data.tasks.length} testid="search-tasks" />
          {data.tasks.map((t) => (
            <Link
              key={t.id}
              to="/aufgaben"
              className="block px-6 py-4 border-b border-[var(--border)] last:border-b-0 row-hover"
              data-testid={`search-task-${t.id}`}
            >
              <div className="flex items-center justify-between">
                <div className="min-w-0">
                  <div className="text-sm font-medium truncate">{t.title}</div>
                  {t.description && <div className="text-xs text-neutral-500 truncate mt-0.5">{t.description}</div>}
                </div>
                <div className="flex items-center gap-4 label-meta shrink-0">
                  <span>Prio: {PRIO_LABELS[t.priority]}</span>
                  <span>{fmtDate(t.due_date)}</span>
                  <span>{t.status}</span>
                </div>
              </div>
            </Link>
          ))}
        </section>
      )}

      {data?.documents?.length > 0 && (
        <section className="bg-white border border-[var(--border)]">
          <SectionHeader icon={FileText} label="Dokumente" count={data.documents.length} testid="search-docs" />
          {data.documents.map((d) => (
            <Link
              key={d.id}
              to="/dokumente"
              className="block px-6 py-4 border-b border-[var(--border)] last:border-b-0 row-hover"
              data-testid={`search-doc-${d.id}`}
            >
              <div className="text-sm font-medium">{d.original_filename}</div>
              {d.ai_summary && <div className="text-xs text-neutral-600 mt-1 line-clamp-2">{d.ai_summary}</div>}
              <div className="label-meta mt-1">{fmtDateTime(d.created_at)} · {d.event_type || "—"}</div>
            </Link>
          ))}
        </section>
      )}

      {data?.contacts?.length > 0 && (
        <section className="bg-white border border-[var(--border)]">
          <SectionHeader icon={Users} label="Kontakte" count={data.contacts.length} testid="search-contacts" />
          {data.contacts.map((c) => (
            <Link
              key={c.id}
              to="/kontakte"
              className="block px-6 py-4 border-b border-[var(--border)] last:border-b-0 row-hover"
              data-testid={`search-contact-${c.id}`}
            >
              <div className="text-sm font-medium">{c.name}</div>
              <div className="text-xs text-neutral-500">{c.role} · {c.email}</div>
            </Link>
          ))}
        </section>
      )}

      {data?.rules?.length > 0 && (
        <section className="bg-white border border-[var(--border)]">
          <SectionHeader icon={GitBranch} label="Regeln" count={data.rules.length} testid="search-rules" />
          {data.rules.map((r) => (
            <Link
              key={r.id}
              to="/regeln"
              className="block px-6 py-4 border-b border-[var(--border)] last:border-b-0 row-hover"
              data-testid={`search-rule-${r.id}`}
            >
              <div className="text-sm font-medium">{r.name}</div>
              <div className="text-xs text-neutral-500">{r.description || r.trigger_event}</div>
            </Link>
          ))}
        </section>
      )}

      {data?.communications?.length > 0 && (
        <section className="bg-white border border-[var(--border)]">
          <SectionHeader icon={PaperPlaneTilt} label="Kommunikation" count={data.communications.length} testid="search-communications" />
          {data.communications.map((c) => (
            <Link
              key={c.id}
              to="/kommunikation"
              className="block px-6 py-4 border-b border-[var(--border)] last:border-b-0 row-hover"
              data-testid={`search-comm-${c.id}`}
            >
              <div className="text-sm font-medium">{c.subject || "(ohne Betreff)"}</div>
              <div className="label-meta mt-1">{c.channel} · {c.direction} · {fmtDateTime(c.occurred_at)} · {c.status}</div>
              {c.notes && <div className="text-xs text-neutral-500 mt-1 line-clamp-2">{c.notes}</div>}
            </Link>
          ))}
        </section>
      )}
    </div>
  );
}
