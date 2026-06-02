import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash, PencilSimple, X, Lightning, ArrowRight, Power } from "@phosphor-icons/react";
import { toast } from "sonner";
import { api, EVENT_TYPES, PRIO_LABELS, fmtDateTime } from "@/lib/api";
import { Loading } from "@/components/Layout";

const empty = {
  name: "",
  description: "",
  trigger_event: "arztzeugnis_eingegangen",
  trigger_contact_id: "",
  actions: [],
  enabled: true,
};

export default function Rules() {
  const qc = useQueryClient();
  const [drawer, setDrawer] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(empty);

  const { data: rules = [], isLoading } = useQuery({
    queryKey: ["rules"],
    queryFn: async () => (await api.get("/rules")).data,
  });
  const { data: contacts = [] } = useQuery({
    queryKey: ["contacts"],
    queryFn: async () => (await api.get("/contacts")).data,
  });

  const saveMut = useMutation({
    mutationFn: async (payload) => {
      const body = { ...payload, trigger_contact_id: payload.trigger_contact_id || null };
      if (editing) return (await api.put(`/rules/${editing.id}`, body)).data;
      return (await api.post("/rules", body)).data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["rules"] });
      qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
      toast.success(editing ? "Regel aktualisiert" : "Regel erstellt");
      setDrawer(false);
      setEditing(null);
      setForm(empty);
    },
    onError: () => toast.error("Fehler beim Speichern"),
  });

  const delMut = useMutation({
    mutationFn: async (id) => (await api.delete(`/rules/${id}`)).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["rules"] });
      toast.success("Regel gelöscht");
    },
  });

  const toggleMut = useMutation({
    mutationFn: async (r) => (await api.put(`/rules/${r.id}`, { ...r, enabled: !r.enabled })).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["rules"] }),
  });

  const fireMut = useMutation({
    mutationFn: async (rule) =>
      (await api.post("/events", {
        type: rule.trigger_event,
        contact_id: rule.trigger_contact_id,
        description: `Manuell ausgelöst (Test): ${rule.name}`,
      })).data,
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ["rules"] });
      qc.invalidateQueries({ queryKey: ["tasks"] });
      qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
      toast.success(`${data.created_tasks.length} Aufgabe(n) erzeugt`);
    },
  });

  const openEdit = (r) => {
    setEditing(r);
    setForm({
      name: r.name,
      description: r.description || "",
      trigger_event: r.trigger_event,
      trigger_contact_id: r.trigger_contact_id || "",
      actions: r.actions || [],
      enabled: r.enabled,
    });
    setDrawer(true);
  };

  const addAction = () =>
    setForm({
      ...form,
      actions: [...form.actions, { type: "create_task", params: { title: "", priority: "normal" } }],
    });
  const updateAction = (i, patch) => {
    const copy = [...form.actions];
    copy[i] = { ...copy[i], ...patch, params: { ...copy[i].params, ...(patch.params || {}) } };
    setForm({ ...form, actions: copy });
  };
  const removeAction = (i) => setForm({ ...form, actions: form.actions.filter((_, idx) => idx !== i) });

  if (isLoading) return <Loading />;

  return (
    <div className="p-8 space-y-6 slide-in-up" data-testid="rules-page">
      <div className="flex items-end justify-between">
        <div>
          <div className="label-meta mb-2">{rules.length} Regeln · {rules.filter(r => r.enabled).length} aktiv</div>
          <h1 className="font-display font-black text-5xl tracking-tighter">Regeln.</h1>
          <p className="mt-2 text-neutral-600 text-sm max-w-2xl">
            Wenn ein Auslöser eintritt (z.B. Arztzeugnis für Person X), führe automatisch eine oder mehrere Aktionen aus.
          </p>
        </div>
        <button
          onClick={() => {
            setEditing(null);
            setForm(empty);
            setDrawer(true);
          }}
          className="px-5 py-3 bg-[var(--primary)] text-white text-sm hover:bg-[var(--primary-hover)] inline-flex items-center gap-2"
          data-testid="rule-new-btn"
        >
          <Plus size={14} /> Neue Regel
        </button>
      </div>

      <div className="space-y-0 bg-white border border-[var(--border)]">
        {rules.length === 0 ? (
          <div className="p-12 text-center">
            <div className="label-meta mb-2">Noch keine Regeln definiert</div>
            <p className="text-sm text-neutral-500">
              Erstelle deine erste Regel — z.B. "Wenn Arztzeugnis für Frau Müller eingeht → Aufgabe an HR weiterleiten".
            </p>
          </div>
        ) : (
          rules.map((r) => {
            const contact = contacts.find((c) => c.id === r.trigger_contact_id);
            return (
              <div key={r.id} className="border-b border-[var(--border)] last:border-b-0 p-6" data-testid={`rule-card-${r.id}`}>
                <div className="flex items-start justify-between mb-4">
                  <div className="flex items-center gap-3">
                    <button
                      onClick={() => toggleMut.mutate(r)}
                      className={`w-2 h-2 ${r.enabled ? "bg-[var(--success)] pulse-dot" : "bg-neutral-300"}`}
                      data-testid={`rule-toggle-${r.id}`}
                    />
                    <h3 className="font-display font-bold text-xl">{r.name}</h3>
                    {!r.enabled && <span className="label-meta">Deaktiviert</span>}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => fireMut.mutate(r)}
                      className="px-3 py-1.5 border border-[var(--primary)] text-[var(--primary)] hover:bg-[var(--primary)] hover:text-white text-xs inline-flex items-center gap-1.5"
                      data-testid={`rule-fire-${r.id}`}
                    >
                      <Lightning size={12} weight="fill" /> Test
                    </button>
                    <button onClick={() => openEdit(r)} className="text-neutral-500 hover:text-black p-1.5" data-testid={`rule-edit-${r.id}`}>
                      <PencilSimple size={14} />
                    </button>
                    <button
                      onClick={() => {
                        if (window.confirm("Regel löschen?")) delMut.mutate(r.id);
                      }}
                      className="text-neutral-500 hover:text-[var(--danger)] p-1.5"
                      data-testid={`rule-delete-${r.id}`}
                    >
                      <Trash size={14} />
                    </button>
                  </div>
                </div>

                {/* Flow */}
                <div className="flex items-stretch gap-0 bg-[var(--bg)] border border-[var(--border)] p-4">
                  {/* Trigger */}
                  <div className="border border-black bg-white p-4 min-w-[220px]">
                    <div className="label-meta mb-2 text-[var(--primary)]">WENN</div>
                    <div className="font-mono-ui text-xs uppercase">{r.trigger_event}</div>
                    {contact && (
                      <div className="text-xs text-neutral-600 mt-2">
                        für <span className="font-medium">{contact.name}</span>
                      </div>
                    )}
                    {!contact && r.trigger_contact_id && (
                      <div className="text-xs text-neutral-400 mt-2">Person nicht gefunden</div>
                    )}
                    {!r.trigger_contact_id && (
                      <div className="text-xs text-neutral-500 mt-2">jede Person</div>
                    )}
                  </div>

                  <div className="flex items-center px-6">
                    <div className="connector w-12"></div>
                  </div>

                  {/* Actions */}
                  <div className="flex-1 flex flex-wrap gap-2">
                    {r.actions.length === 0 ? (
                      <div className="border border-dashed border-neutral-300 p-4 text-xs text-neutral-400 flex items-center">
                        Keine Aktionen
                      </div>
                    ) : (
                      r.actions.map((a, i) => (
                        <div key={i} className="border border-black bg-white p-4 min-w-[200px]">
                          <div className="label-meta mb-2 text-black">DANN</div>
                          <div className="font-mono-ui text-xs uppercase mb-1">{a.type}</div>
                          <div className="text-xs text-neutral-700">
                            {a.params?.title || a.params?.message || "—"}
                          </div>
                          {a.params?.priority && (
                            <div className="label-meta mt-1">Prio: {PRIO_LABELS[a.params.priority]}</div>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Stats */}
                <div className="flex items-center gap-6 mt-4 label-meta">
                  <span>Ausgelöst: <span className="text-black font-bold">{r.trigger_count || 0}</span>x</span>
                  <span>Zuletzt: {r.last_triggered ? fmtDateTime(r.last_triggered) : "nie"}</span>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Drawer */}
      {drawer && (
        <div className="fixed inset-0 bg-black/40 z-40 flex justify-end" onClick={() => setDrawer(false)} data-testid="rule-drawer">
          <div
            className="w-[640px] bg-white h-full overflow-auto slide-in-up border-l border-[var(--border)]"
            onClick={(e) => e.stopPropagation()}
          >
            <header className="flex items-center justify-between px-6 py-5 border-b border-[var(--border)]">
              <h2 className="font-display font-bold text-2xl">{editing ? "Regel bearbeiten" : "Neue Regel"}</h2>
              <button onClick={() => setDrawer(false)} className="text-neutral-500 hover:text-black">
                <X size={20} />
              </button>
            </header>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!form.name.trim()) return toast.error("Name ist erforderlich");
                if (form.actions.length === 0) return toast.error("Mindestens eine Aktion erforderlich");
                saveMut.mutate(form);
              }}
              className="p-6 space-y-6"
            >
              <Field label="Regelname" required>
                <input
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full border border-neutral-300 px-3 py-2 bg-white"
                  placeholder="z.B. Arztzeugnis Frau Müller → HR"
                  data-testid="rule-form-name"
                />
              </Field>
              <Field label="Beschreibung">
                <input
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="w-full border border-neutral-300 px-3 py-2 bg-white"
                  data-testid="rule-form-description"
                />
              </Field>

              <div className="border border-black p-4">
                <div className="label-meta mb-3 text-[var(--primary)]">WENN — Auslöser</div>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Ereignis-Typ">
                    <select
                      value={form.trigger_event}
                      onChange={(e) => setForm({ ...form, trigger_event: e.target.value })}
                      className="w-full border border-neutral-300 px-3 py-2 bg-white"
                      data-testid="rule-form-trigger"
                    >
                      {EVENT_TYPES.map((t) => (
                        <option key={t.value} value={t.value}>{t.label}</option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Person (optional)">
                    <select
                      value={form.trigger_contact_id}
                      onChange={(e) => setForm({ ...form, trigger_contact_id: e.target.value })}
                      className="w-full border border-neutral-300 px-3 py-2 bg-white"
                      data-testid="rule-form-trigger-contact"
                    >
                      <option value="">Jede Person</option>
                      {contacts.map((c) => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                    </select>
                  </Field>
                </div>
              </div>

              <div className="border border-black p-4">
                <div className="flex items-center justify-between mb-3">
                  <div className="label-meta">DANN — Aktionen</div>
                  <button
                    type="button"
                    onClick={addAction}
                    className="text-xs underline"
                    data-testid="rule-add-action"
                  >
                    + Aktion hinzufügen
                  </button>
                </div>
                <div className="space-y-3">
                  {form.actions.length === 0 && <div className="label-meta">Noch keine Aktionen</div>}
                  {form.actions.map((a, i) => (
                    <div key={i} className="border border-neutral-300 p-3 bg-[var(--bg)]" data-testid={`rule-action-${i}`}>
                      <div className="flex items-center gap-2 mb-2">
                        <select
                          value={a.type}
                          onChange={(e) => updateAction(i, { type: e.target.value })}
                          className="border border-neutral-300 px-2 py-1 text-xs bg-white"
                          data-testid={`rule-action-type-${i}`}
                        >
                          <option value="create_task">Aufgabe erstellen</option>
                          <option value="forward">Weiterleiten</option>
                          <option value="notify">Benachrichtigen</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => removeAction(i)}
                          className="ml-auto text-neutral-500 hover:text-[var(--danger)]"
                          data-testid={`rule-action-remove-${i}`}
                        >
                          <Trash size={14} />
                        </button>
                      </div>
                      {(a.type === "create_task" || a.type === "forward") && (
                        <div className="space-y-2">
                          <input
                            value={a.params?.title || ""}
                            onChange={(e) => updateAction(i, { params: { title: e.target.value } })}
                            placeholder={a.type === "forward" ? "Weiterleiten an … (Titel)" : "Aufgaben-Titel"}
                            className="w-full border border-neutral-300 px-2 py-1.5 text-sm bg-white"
                            data-testid={`rule-action-title-${i}`}
                          />
                          <div className="grid grid-cols-2 gap-2">
                            <select
                              value={a.params?.priority || "normal"}
                              onChange={(e) => updateAction(i, { params: { priority: e.target.value } })}
                              className="border border-neutral-300 px-2 py-1.5 text-xs bg-white"
                            >
                              {Object.entries(PRIO_LABELS).map(([k, v]) => (
                                <option key={k} value={k}>Prio: {v}</option>
                              ))}
                            </select>
                            <select
                              value={a.params?.contact_id || ""}
                              onChange={(e) => updateAction(i, { params: { contact_id: e.target.value || null } })}
                              className="border border-neutral-300 px-2 py-1.5 text-xs bg-white"
                            >
                              <option value="">An: (gleiche Person)</option>
                              {contacts.map((c) => (
                                <option key={c.id} value={c.id}>An: {c.name}</option>
                              ))}
                            </select>
                          </div>
                        </div>
                      )}
                      {a.type === "notify" && (
                        <input
                          value={a.params?.message || ""}
                          onChange={(e) => updateAction(i, { params: { message: e.target.value } })}
                          placeholder="Benachrichtigungs-Text"
                          className="w-full border border-neutral-300 px-2 py-1.5 text-sm bg-white"
                        />
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={form.enabled}
                  onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
                  data-testid="rule-form-enabled"
                />
                Regel aktiviert
              </label>

              <div className="flex gap-3 pt-4 border-t border-[var(--border)]">
                <button
                  type="submit"
                  disabled={saveMut.isPending}
                  className="flex-1 px-5 py-3 bg-[var(--primary)] text-white hover:bg-[var(--primary-hover)] disabled:opacity-50"
                  data-testid="rule-form-submit"
                >
                  {saveMut.isPending ? "Speichere…" : editing ? "Speichern" : "Erstellen"}
                </button>
                <button
                  type="button"
                  onClick={() => setDrawer(false)}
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
