import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Plus,
  Trash,
  PencilSimple,
  X,
  Envelope,
  Phone,
  ChatCircle,
  WhatsappLogo,
  Users as MeetingIcon,
  Article,
  ArrowUpRight,
  ArrowDownLeft,
  CheckCircle,
  Clock,
} from "@phosphor-icons/react";
import { toast } from "sonner";
import { api, fmtDate, fmtDateTime, isOverdue } from "@/lib/api";
import { Loading } from "@/components/Layout";

const CHANNELS = [
  { value: "email", label: "E-Mail", Icon: Envelope },
  { value: "call", label: "Anruf", Icon: Phone },
  { value: "sms", label: "SMS", Icon: ChatCircle },
  { value: "whatsapp", label: "WhatsApp", Icon: WhatsappLogo },
  { value: "meeting", label: "Termin", Icon: MeetingIcon },
  { value: "letter", label: "Brief", Icon: Article },
];

const STATUS_LABELS = {
  awaiting_response: "Wartet auf Antwort",
  responded: "Beantwortet",
  closed: "Geschlossen",
  info: "Nur Notiz",
};

const channelMeta = (value) => CHANNELS.find((c) => c.value === value) || { label: value, Icon: ChatCircle };

const empty = {
  channel: "email",
  direction: "outgoing",
  contact_id: "",
  subject: "",
  notes: "",
  occurred_at: "",
  status: "awaiting_response",
  follow_up_date: "",
};

export default function Communications() {
  const qc = useQueryClient();
  const [filter, setFilter] = useState("all");
  const [drawer, setDrawer] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(empty);

  const { data: items = [], isLoading } = useQuery({
    queryKey: ["communications", filter],
    queryFn: async () =>
      (await api.get("/communications", { params: filter !== "all" ? { status: filter } : {} })).data,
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
        occurred_at: payload.occurred_at ? new Date(payload.occurred_at).toISOString() : null,
        follow_up_date: payload.follow_up_date ? new Date(payload.follow_up_date).toISOString() : null,
        linked_document_ids: payload.linked_document_ids || [],
      };
      if (editing) return (await api.put(`/communications/${editing.id}`, body)).data;
      return (await api.post("/communications", body)).data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["communications"] });
      qc.invalidateQueries({ queryKey: ["tasks"] });
      qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
      toast.success(editing ? "Eintrag aktualisiert" : "Kommunikation erfasst");
      closeDrawer();
    },
    onError: () => toast.error("Fehler beim Speichern"),
  });

  const respondMut = useMutation({
    mutationFn: async (id) => (await api.post(`/communications/${id}/respond`)).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["communications"] });
      qc.invalidateQueries({ queryKey: ["tasks"] });
      qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
      toast.success("Als beantwortet markiert");
    },
  });

  const delMut = useMutation({
    mutationFn: async (id) => (await api.delete(`/communications/${id}`)).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["communications"] });
      qc.invalidateQueries({ queryKey: ["tasks"] });
      toast.success("Eintrag gelöscht");
    },
  });

  const openCreate = () => {
    setEditing(null);
    setForm({ ...empty, occurred_at: toLocalInput(new Date()) });
    setDrawer(true);
  };
  const openEdit = (it) => {
    setEditing(it);
    setForm({
      ...it,
      contact_id: it.contact_id || "",
      occurred_at: it.occurred_at ? toLocalInput(new Date(it.occurred_at)) : "",
      follow_up_date: it.follow_up_date ? toLocalInput(new Date(it.follow_up_date)) : "",
    });
    setDrawer(true);
  };
  const closeDrawer = () => {
    setDrawer(false);
    setEditing(null);
    setForm(empty);
  };

  if (isLoading) return <Loading />;

  return (
    <div className="p-8 space-y-6 slide-in-up" data-testid="communications-page">
      <div className="flex items-end justify-between">
        <div>
          <div className="label-meta mb-2">{items.length} Einträge</div>
          <h1 className="font-display font-black text-5xl tracking-tighter">Kommunikation.</h1>
          <p className="mt-2 text-neutral-600 text-sm max-w-2xl">
            Erfasse E-Mails, Anrufe, Nachrichten und Termine. Bei "Wartet auf Antwort" mit Fälligkeitsdatum wird automatisch eine Nachfass-Aufgabe erzeugt.
          </p>
        </div>
        <button
          onClick={openCreate}
          className="px-5 py-3 bg-[var(--primary)] text-white text-sm hover:bg-[var(--primary-hover)] inline-flex items-center gap-2"
          data-testid="comm-new-btn"
        >
          <Plus size={14} /> Neuer Eintrag
        </button>
      </div>

      {/* Filter */}
      <div className="flex border border-[var(--border)] bg-white w-fit" data-testid="comm-filters">
        {[
          { id: "all", label: "Alle" },
          { id: "awaiting_response", label: "Wartet auf Antwort" },
          { id: "responded", label: "Beantwortet" },
          { id: "closed", label: "Geschlossen" },
          { id: "info", label: "Nur Notiz" },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setFilter(tab.id)}
            data-testid={`comm-filter-${tab.id}`}
            className={`px-5 py-2 text-sm border-r border-[var(--border)] last:border-r-0 ${
              filter === tab.id ? "bg-black text-white" : "hover:bg-neutral-50"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* List */}
      <div className="bg-white border border-[var(--border)]">
        {items.length === 0 ? (
          <div className="p-12 text-center label-meta">Noch keine Einträge.</div>
        ) : (
          items.map((c) => {
            const meta = channelMeta(c.channel);
            const Icon = meta.Icon;
            const contact = contacts.find((x) => x.id === c.contact_id);
            const overdue = c.status === "awaiting_response" && isOverdue(c.follow_up_date);
            return (
              <div
                key={c.id}
                className="px-6 py-5 border-b border-[var(--border)] last:border-b-0 row-hover"
                data-testid={`comm-row-${c.id}`}
              >
                <div className="flex items-start gap-4">
                  <div className="w-9 h-9 border border-black flex items-center justify-center shrink-0">
                    <Icon size={16} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="label-meta border border-neutral-300 px-2 py-0.5 inline-flex items-center gap-1">
                        {c.direction === "outgoing" ? <ArrowUpRight size={10} /> : <ArrowDownLeft size={10} />}
                        {c.direction === "outgoing" ? "Gesendet" : "Erhalten"}
                      </span>
                      <span className="label-meta">{meta.label}</span>
                      {contact && <span className="label-meta">· {contact.name}</span>}
                      <span className="label-meta">· {fmtDateTime(c.occurred_at)}</span>
                    </div>
                    <div className="font-medium mt-1.5">{c.subject || "(ohne Betreff)"}</div>
                    {c.notes && <div className="text-sm text-neutral-600 mt-1 whitespace-pre-wrap">{c.notes}</div>}
                    <div className="flex items-center gap-3 mt-3">
                      <StatusBadge status={c.status} overdue={overdue} />
                      {c.follow_up_date && (
                        <span className={`label-meta inline-flex items-center gap-1 ${overdue ? "text-[var(--danger)]" : ""}`}>
                          <Clock size={10} /> Nachfassen: {fmtDate(c.follow_up_date)}
                        </span>
                      )}
                      {c.responded_at && (
                        <span className="label-meta inline-flex items-center gap-1 text-[var(--success)]">
                          <CheckCircle size={10} weight="fill" /> Beantwortet am {fmtDate(c.responded_at)}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {c.status === "awaiting_response" && (
                      <button
                        onClick={() => respondMut.mutate(c.id)}
                        className="px-3 py-1.5 border border-[var(--success)] text-[var(--success)] text-xs hover:bg-[var(--success)] hover:text-white inline-flex items-center gap-1.5"
                        data-testid={`comm-respond-${c.id}`}
                      >
                        <CheckCircle size={12} weight="fill" /> Beantwortet
                      </button>
                    )}
                    <button
                      onClick={() => openEdit(c)}
                      className="p-1.5 text-neutral-500 hover:text-black"
                      data-testid={`comm-edit-${c.id}`}
                    >
                      <PencilSimple size={14} />
                    </button>
                    <button
                      onClick={() => {
                        if (window.confirm("Eintrag löschen?")) delMut.mutate(c.id);
                      }}
                      className="p-1.5 text-neutral-500 hover:text-[var(--danger)]"
                      data-testid={`comm-delete-${c.id}`}
                    >
                      <Trash size={14} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Drawer */}
      {drawer && (
        <div className="fixed inset-0 bg-black/40 z-40 flex justify-end" onClick={closeDrawer} data-testid="comm-drawer">
          <div
            className="w-[520px] bg-white h-full overflow-auto slide-in-up border-l border-[var(--border)]"
            onClick={(e) => e.stopPropagation()}
          >
            <header className="flex items-center justify-between px-6 py-5 border-b border-[var(--border)]">
              <h2 className="font-display font-bold text-2xl">{editing ? "Eintrag bearbeiten" : "Neuer Eintrag"}</h2>
              <button onClick={closeDrawer} className="text-neutral-500 hover:text-black">
                <X size={20} />
              </button>
            </header>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!form.subject?.trim() && !form.notes?.trim()) {
                  return toast.error("Betreff oder Notiz erforderlich");
                }
                saveMut.mutate(form);
              }}
              className="p-6 space-y-5"
            >
              {/* Channel chips */}
              <div>
                <div className="label-meta mb-2">Kanal</div>
                <div className="flex flex-wrap gap-2" data-testid="comm-form-channels">
                  {CHANNELS.map(({ value, label, Icon }) => (
                    <button
                      type="button"
                      key={value}
                      onClick={() => setForm({ ...form, channel: value })}
                      className={`px-3 py-2 border inline-flex items-center gap-2 text-sm ${
                        form.channel === value
                          ? "border-black bg-black text-white"
                          : "border-neutral-300 hover:bg-neutral-50"
                      }`}
                      data-testid={`comm-form-channel-${value}`}
                    >
                      <Icon size={14} />
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Direction */}
              <div>
                <div className="label-meta mb-2">Richtung</div>
                <div className="flex gap-2">
                  {[
                    { value: "outgoing", label: "Gesendet / Initiiert", Icon: ArrowUpRight },
                    { value: "incoming", label: "Erhalten / Eingegangen", Icon: ArrowDownLeft },
                  ].map(({ value, label, Icon }) => (
                    <button
                      type="button"
                      key={value}
                      onClick={() => setForm({ ...form, direction: value })}
                      className={`flex-1 px-3 py-2 border inline-flex items-center justify-center gap-2 text-sm ${
                        form.direction === value
                          ? "border-[var(--primary)] bg-[var(--primary)] text-white"
                          : "border-neutral-300 hover:bg-neutral-50"
                      }`}
                      data-testid={`comm-form-direction-${value}`}
                    >
                      <Icon size={14} />
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <Field label="Person">
                <select
                  value={form.contact_id}
                  onChange={(e) => setForm({ ...form, contact_id: e.target.value })}
                  className="w-full border border-neutral-300 px-3 py-2 bg-white"
                  data-testid="comm-form-contact"
                >
                  <option value="">— Keine —</option>
                  {contacts.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </Field>

              <Field label="Betreff / Anlass">
                <input
                  value={form.subject}
                  onChange={(e) => setForm({ ...form, subject: e.target.value })}
                  className="w-full border border-neutral-300 px-3 py-2 bg-white"
                  placeholder="z.B. Rückfrage Arztzeugnis"
                  data-testid="comm-form-subject"
                />
              </Field>

              <Field label="Notizen">
                <textarea
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  rows={4}
                  className="w-full border border-neutral-300 px-3 py-2 bg-white resize-none"
                  placeholder="Was wurde besprochen / vereinbart?"
                  data-testid="comm-form-notes"
                />
              </Field>

              <div className="grid grid-cols-2 gap-4">
                <Field label="Zeitpunkt">
                  <input
                    type="datetime-local"
                    value={form.occurred_at}
                    onChange={(e) => setForm({ ...form, occurred_at: e.target.value })}
                    className="w-full border border-neutral-300 px-3 py-2 bg-white"
                    data-testid="comm-form-occurred"
                  />
                </Field>
                <Field label="Status">
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value })}
                    className="w-full border border-neutral-300 px-3 py-2 bg-white"
                    data-testid="comm-form-status"
                  >
                    {Object.entries(STATUS_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                </Field>
              </div>

              {form.status === "awaiting_response" && (
                <Field label="Nachfassen am (optional)">
                  <input
                    type="datetime-local"
                    value={form.follow_up_date}
                    onChange={(e) => setForm({ ...form, follow_up_date: e.target.value })}
                    className="w-full border border-neutral-300 px-3 py-2 bg-white"
                    data-testid="comm-form-followup"
                  />
                  <div className="label-meta mt-2">
                    Beim Speichern wird automatisch eine "Nachfassen"-Aufgabe erstellt.
                  </div>
                </Field>
              )}

              <div className="flex gap-3 pt-4 border-t border-[var(--border)]">
                <button
                  type="submit"
                  disabled={saveMut.isPending}
                  className="flex-1 px-5 py-3 bg-[var(--primary)] text-white hover:bg-[var(--primary-hover)] disabled:opacity-50"
                  data-testid="comm-form-submit"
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

const StatusBadge = ({ status, overdue }) => {
  const map = {
    awaiting_response: overdue ? "bg-[var(--danger)] text-white" : "bg-amber-100 text-amber-900",
    responded: "bg-green-100 text-green-900",
    closed: "border border-neutral-300 text-neutral-700",
    info: "border border-neutral-200 text-neutral-500",
  };
  return (
    <span className={`label-meta px-2 py-0.5 ${map[status]}`}>
      {STATUS_LABELS[status]}
      {overdue ? " · ÜBERFÄLLIG" : ""}
    </span>
  );
};

const toLocalInput = (d) => {
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
