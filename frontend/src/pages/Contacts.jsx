import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash, PencilSimple, X, User as UserIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { api, fmtDate } from "@/lib/api";
import { Loading } from "@/components/Layout";

const empty = { name: "", role: "", email: "", phone: "", notes: "" };

export default function Contacts() {
  const qc = useQueryClient();
  const [drawer, setDrawer] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(empty);

  const { data: contacts = [], isLoading } = useQuery({
    queryKey: ["contacts"],
    queryFn: async () => (await api.get("/contacts")).data,
  });

  const saveMut = useMutation({
    mutationFn: async (payload) => {
      if (editing) return (await api.put(`/contacts/${editing.id}`, payload)).data;
      return (await api.post("/contacts", payload)).data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["contacts"] });
      toast.success(editing ? "Kontakt aktualisiert" : "Kontakt erstellt");
      setDrawer(false);
      setEditing(null);
      setForm(empty);
    },
    onError: () => toast.error("Fehler beim Speichern"),
  });

  const delMut = useMutation({
    mutationFn: async (id) => (await api.delete(`/contacts/${id}`)).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["contacts"] });
      toast.success("Kontakt gelöscht");
    },
  });

  if (isLoading) return <Loading />;

  return (
    <div className="p-8 space-y-6 slide-in-up" data-testid="contacts-page">
      <div className="flex items-end justify-between">
        <div>
          <div className="label-meta mb-2">{contacts.length} Personen</div>
          <h1 className="font-display font-black text-5xl tracking-tighter">Kontakte.</h1>
          <p className="mt-2 text-neutral-600 text-sm max-w-xl">
            Personen, die in Auslösern oder Aktionen referenziert werden — z.B. Mitarbeitende, HR-Kontakte, Lieferanten.
          </p>
        </div>
        <button
          onClick={() => {
            setEditing(null);
            setForm(empty);
            setDrawer(true);
          }}
          className="px-5 py-3 bg-[var(--primary)] text-white text-sm hover:bg-[var(--primary-hover)] inline-flex items-center gap-2"
          data-testid="contact-new-btn"
        >
          <Plus size={14} /> Neuer Kontakt
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-0 bg-white border border-[var(--border)]">
        {contacts.length === 0 ? (
          <div className="col-span-3 p-12 text-center label-meta">Noch keine Kontakte. Erstelle den ersten.</div>
        ) : (
          contacts.map((c) => (
            <div
              key={c.id}
              className="p-6 border-r border-b border-[var(--border)] row-hover relative group"
              data-testid={`contact-card-${c.id}`}
            >
              <div className="flex items-start gap-4">
                <div className="w-10 h-10 bg-black text-white flex items-center justify-center font-display font-bold text-sm">
                  {c.name?.slice(0, 2).toUpperCase()}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="font-medium truncate">{c.name}</div>
                  {c.role && <div className="text-xs text-neutral-600 truncate">{c.role}</div>}
                  {c.email && <div className="text-xs text-neutral-500 truncate mt-1">{c.email}</div>}
                  {c.phone && <div className="text-xs text-neutral-500 font-mono-ui">{c.phone}</div>}
                  <div className="label-meta mt-3">Seit {fmtDate(c.created_at)}</div>
                </div>
              </div>
              <div className="absolute top-3 right-3 opacity-0 group-hover:opacity-100 flex gap-1">
                <button
                  onClick={() => {
                    setEditing(c);
                    setForm({
                      name: c.name,
                      role: c.role || "",
                      email: c.email || "",
                      phone: c.phone || "",
                      notes: c.notes || "",
                    });
                    setDrawer(true);
                  }}
                  className="p-1.5 hover:bg-neutral-100 text-neutral-600"
                  data-testid={`contact-edit-${c.id}`}
                >
                  <PencilSimple size={14} />
                </button>
                <button
                  onClick={() => {
                    if (window.confirm("Kontakt löschen?")) delMut.mutate(c.id);
                  }}
                  className="p-1.5 hover:bg-neutral-100 text-[var(--danger)]"
                  data-testid={`contact-delete-${c.id}`}
                >
                  <Trash size={14} />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {drawer && (
        <div className="fixed inset-0 bg-black/40 z-40 flex justify-end" onClick={() => setDrawer(false)} data-testid="contact-drawer">
          <div
            className="w-[480px] bg-white h-full overflow-auto slide-in-up border-l border-[var(--border)]"
            onClick={(e) => e.stopPropagation()}
          >
            <header className="flex items-center justify-between px-6 py-5 border-b border-[var(--border)]">
              <h2 className="font-display font-bold text-2xl">{editing ? "Kontakt bearbeiten" : "Neuer Kontakt"}</h2>
              <button onClick={() => setDrawer(false)} className="text-neutral-500 hover:text-black">
                <X size={20} />
              </button>
            </header>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!form.name.trim()) return toast.error("Name ist erforderlich");
                saveMut.mutate(form);
              }}
              className="p-6 space-y-5"
            >
              {[
                { k: "name", label: "Name", required: true, testid: "contact-form-name" },
                { k: "role", label: "Rolle / Funktion", testid: "contact-form-role" },
                { k: "email", label: "E-Mail", testid: "contact-form-email" },
                { k: "phone", label: "Telefon", testid: "contact-form-phone" },
              ].map((f) => (
                <div key={f.k}>
                  <div className="label-meta mb-2">
                    {f.label} {f.required && <span className="text-[var(--danger)]">*</span>}
                  </div>
                  <input
                    value={form[f.k]}
                    onChange={(e) => setForm({ ...form, [f.k]: e.target.value })}
                    className="w-full border border-neutral-300 px-3 py-2 bg-white"
                    data-testid={f.testid}
                  />
                </div>
              ))}
              <div>
                <div className="label-meta mb-2">Notizen</div>
                <textarea
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  rows={4}
                  className="w-full border border-neutral-300 px-3 py-2 bg-white resize-none"
                  data-testid="contact-form-notes"
                />
              </div>
              <div className="flex gap-3 pt-4 border-t border-[var(--border)]">
                <button
                  type="submit"
                  disabled={saveMut.isPending}
                  className="flex-1 px-5 py-3 bg-[var(--primary)] text-white hover:bg-[var(--primary-hover)] disabled:opacity-50"
                  data-testid="contact-form-submit"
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
