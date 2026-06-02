import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash, PencilSimple, CheckCircle, Circle, X, ArrowClockwise } from "@phosphor-icons/react";
import { toast } from "sonner";
import { api, fmtDate, isOverdue, PRIO_LABELS, STATUS_LABELS } from "@/lib/api";
import { Loading } from "@/components/Layout";

const emptyTask = {
  title: "",
  description: "",
  due_date: "",
  priority: "normal",
  status: "open",
  contact_id: "",
  tags: [],
  recurrence: "none",
};

const RECURRENCE_LABELS = {
  none: "Einmalig",
  daily: "Täglich",
  weekly: "Wöchentlich",
  monthly: "Monatlich",
};

const StatusIcon = ({ s }) => {
  if (s === "done") return <CheckCircle size={18} weight="fill" className="text-[var(--success)]" />;
  if (s === "in_progress") return <ArrowClockwise size={18} className="text-[var(--primary)]" />;
  return <Circle size={18} className="text-neutral-400" />;
};

export default function Tasks() {
  const qc = useQueryClient();
  const [filter, setFilter] = useState("all");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(emptyTask);

  const { data: tasks = [], isLoading } = useQuery({
    queryKey: ["tasks", filter],
    queryFn: async () =>
      (await api.get("/tasks", { params: filter !== "all" ? { status: filter } : {} })).data,
  });
  const { data: contacts = [] } = useQuery({
    queryKey: ["contacts"],
    queryFn: async () => (await api.get("/contacts")).data,
  });

  const saveMut = useMutation({
    mutationFn: async (payload) => {
      const body = {
        ...payload,
        contact_id: payload.contact_id || null,
        due_date: payload.due_date ? new Date(payload.due_date).toISOString() : null,
        tags: payload.tags || [],
        recurrence: payload.recurrence || "none",
      };
      if (editing) {
        return (await api.put(`/tasks/${editing.id}`, body)).data;
      }
      return (await api.post("/tasks", body)).data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tasks"] });
      qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
      toast.success(editing ? "Aufgabe aktualisiert" : "Aufgabe erstellt");
      closeDrawer();
    },
    onError: () => toast.error("Fehler beim Speichern"),
  });

  const statusMut = useMutation({
    mutationFn: async ({ id, status }) =>
      (await api.patch(`/tasks/${id}/status`, null, { params: { status } })).data,
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ["tasks"] });
      qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
      if (data?.spawned_task_id) {
        toast.success("Nächste wiederkehrende Instanz erstellt");
      }
    },
  });

  const delMut = useMutation({
    mutationFn: async (id) => (await api.delete(`/tasks/${id}`)).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tasks"] });
      qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
      toast.success("Aufgabe gelöscht");
    },
  });

  const openCreate = () => {
    setEditing(null);
    setForm(emptyTask);
    setDrawerOpen(true);
  };
  const openEdit = (t) => {
    setEditing(t);
    setForm({
      ...t,
      due_date: t.due_date ? t.due_date.slice(0, 16) : "",
      contact_id: t.contact_id || "",
    });
    setDrawerOpen(true);
  };
  const closeDrawer = () => {
    setDrawerOpen(false);
    setEditing(null);
    setForm(emptyTask);
  };

  if (isLoading) return <Loading />;

  return (
    <div className="p-8 space-y-6 slide-in-up" data-testid="tasks-page">
      <div className="flex items-end justify-between">
        <div>
          <div className="label-meta mb-2">{tasks.length} Einträge</div>
          <h1 className="font-display font-black text-5xl tracking-tighter">Aufgaben.</h1>
        </div>
        <button
          onClick={openCreate}
          className="px-5 py-3 bg-[var(--primary)] text-white text-sm hover:bg-[var(--primary-hover)] inline-flex items-center gap-2"
          data-testid="task-new-btn"
        >
          <Plus size={14} /> Neue Aufgabe
        </button>
      </div>

      {/* Filter Tabs */}
      <div className="flex border border-[var(--border)] bg-white w-fit" data-testid="task-filters">
        {[
          { id: "all", label: "Alle" },
          { id: "open", label: "Offen" },
          { id: "in_progress", label: "In Arbeit" },
          { id: "done", label: "Erledigt" },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setFilter(tab.id)}
            data-testid={`filter-${tab.id}`}
            className={`px-5 py-2 text-sm border-r border-[var(--border)] last:border-r-0 ${
              filter === tab.id ? "bg-black text-white" : "hover:bg-neutral-50"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Table */}
      <div className="bg-white border border-[var(--border)]">
        <div className="grid grid-cols-[40px_1fr_140px_140px_140px_140px_120px] label-meta border-b border-[var(--border)] px-4 py-3">
          <div></div>
          <div>Aufgabe</div>
          <div>Person</div>
          <div>Fällig</div>
          <div>Priorität</div>
          <div>Status</div>
          <div className="text-right">Aktionen</div>
        </div>
        {tasks.length === 0 ? (
          <div className="p-12 text-center label-meta">Keine Aufgaben vorhanden.</div>
        ) : (
          tasks.map((t) => {
            const contact = contacts.find((c) => c.id === t.contact_id);
            const overdue = isOverdue(t.due_date) && t.status !== "done";
            return (
              <div
                key={t.id}
                className="grid grid-cols-[40px_1fr_140px_140px_140px_140px_120px] px-4 py-4 border-b border-[var(--border)] last:border-b-0 row-hover items-center"
                data-testid={`task-row-${t.id}`}
              >
                <button
                  onClick={() =>
                    statusMut.mutate({
                      id: t.id,
                      status: t.status === "done" ? "open" : "done",
                    })
                  }
                  data-testid={`task-toggle-${t.id}`}
                  className="flex items-center justify-center"
                >
                  <StatusIcon s={t.status} />
                </button>
                <div className="min-w-0">
                  <div className={`text-sm font-medium ${t.status === "done" ? "line-through text-neutral-400" : ""}`}>
                    {t.title}
                  </div>
                  {t.description && (
                    <div className="text-xs text-neutral-500 truncate mt-0.5">{t.description}</div>
                  )}
                  {t.source && t.source !== "manual" && (
                    <span className="label-meta mt-1 inline-block text-[var(--primary)]">{t.source}</span>
                  )}
                  {t.recurrence && t.recurrence !== "none" && (
                    <span className="label-meta mt-1 ml-2 inline-block border border-neutral-300 px-1.5" data-testid={`task-recurrence-${t.id}`}>
                      ↻ {RECURRENCE_LABELS[t.recurrence]}
                    </span>
                  )}
                </div>
                <div className="text-xs text-neutral-700 truncate">{contact?.name || "—"}</div>
                <div className={`label-meta ${overdue ? "text-[var(--danger)]" : ""}`}>{fmtDate(t.due_date)}</div>
                <div className="label-meta">{PRIO_LABELS[t.priority]}</div>
                <div>
                  <select
                    value={t.status}
                    onChange={(e) => statusMut.mutate({ id: t.id, status: e.target.value })}
                    className="text-xs border border-neutral-300 px-2 py-1 bg-white"
                    data-testid={`task-status-${t.id}`}
                  >
                    <option value="open">Offen</option>
                    <option value="in_progress">In Arbeit</option>
                    <option value="done">Erledigt</option>
                  </select>
                </div>
                <div className="flex justify-end gap-2">
                  <button onClick={() => openEdit(t)} className="text-neutral-500 hover:text-black p-1" data-testid={`task-edit-${t.id}`}>
                    <PencilSimple size={16} />
                  </button>
                  <button
                    onClick={() => {
                      if (window.confirm("Aufgabe wirklich löschen?")) delMut.mutate(t.id);
                    }}
                    className="text-neutral-500 hover:text-[var(--danger)] p-1"
                    data-testid={`task-delete-${t.id}`}
                  >
                    <Trash size={16} />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 bg-black/40 z-40 flex justify-end" onClick={closeDrawer} data-testid="task-drawer">
          <div
            className="w-[480px] bg-white h-full overflow-auto slide-in-up border-l border-[var(--border)]"
            onClick={(e) => e.stopPropagation()}
          >
            <header className="flex items-center justify-between px-6 py-5 border-b border-[var(--border)]">
              <h2 className="font-display font-bold text-2xl">{editing ? "Aufgabe bearbeiten" : "Neue Aufgabe"}</h2>
              <button onClick={closeDrawer} className="text-neutral-500 hover:text-black" data-testid="task-drawer-close">
                <X size={20} />
              </button>
            </header>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!form.title.trim()) return toast.error("Titel ist erforderlich");
                saveMut.mutate(form);
              }}
              className="p-6 space-y-5"
            >
              <Field label="Titel" required>
                <input
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  className="w-full border border-neutral-300 px-3 py-2 bg-white"
                  data-testid="task-form-title"
                />
              </Field>
              <Field label="Beschreibung">
                <textarea
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  rows={3}
                  className="w-full border border-neutral-300 px-3 py-2 bg-white resize-none"
                  data-testid="task-form-description"
                />
              </Field>
              <div className="grid grid-cols-2 gap-4">
                <Field label="Fällig am">
                  <input
                    type="datetime-local"
                    value={form.due_date}
                    onChange={(e) => setForm({ ...form, due_date: e.target.value })}
                    className="w-full border border-neutral-300 px-3 py-2 bg-white"
                    data-testid="task-form-due"
                  />
                </Field>
                <Field label="Priorität">
                  <select
                    value={form.priority}
                    onChange={(e) => setForm({ ...form, priority: e.target.value })}
                    className="w-full border border-neutral-300 px-3 py-2 bg-white"
                    data-testid="task-form-priority"
                  >
                    {Object.entries(PRIO_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                </Field>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <Field label="Person">
                  <select
                    value={form.contact_id}
                    onChange={(e) => setForm({ ...form, contact_id: e.target.value })}
                    className="w-full border border-neutral-300 px-3 py-2 bg-white"
                    data-testid="task-form-contact"
                  >
                    <option value="">— Keine —</option>
                    {contacts.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Status">
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value })}
                    className="w-full border border-neutral-300 px-3 py-2 bg-white"
                    data-testid="task-form-status"
                  >
                    {Object.entries(STATUS_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                </Field>
              </div>
              <Field label="Wiederholung">
                <select
                  value={form.recurrence || "none"}
                  onChange={(e) => setForm({ ...form, recurrence: e.target.value })}
                  className="w-full border border-neutral-300 px-3 py-2 bg-white"
                  data-testid="task-form-recurrence"
                >
                  {Object.entries(RECURRENCE_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
                <div className="label-meta mt-2">
                  Beim Abhaken einer wiederkehrenden Aufgabe wird automatisch die nächste Instanz erzeugt.
                </div>
              </Field>
              <div className="flex gap-3 pt-4 border-t border-[var(--border)]">
                <button
                  type="submit"
                  disabled={saveMut.isPending}
                  className="flex-1 px-5 py-3 bg-[var(--primary)] text-white hover:bg-[var(--primary-hover)] disabled:opacity-50"
                  data-testid="task-form-submit"
                >
                  {saveMut.isPending ? "Speichere…" : editing ? "Speichern" : "Erstellen"}
                </button>
                <button
                  type="button"
                  onClick={closeDrawer}
                  className="px-5 py-3 border border-neutral-300 hover:bg-neutral-100"
                >
                  Abbrechen
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

const Field = ({ label, children, required }) => (
  <div>
    <div className="label-meta mb-2">
      {label} {required && <span className="text-[var(--danger)]">*</span>}
    </div>
    {children}
  </div>
);
