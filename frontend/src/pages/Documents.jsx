import React, { useState, useRef } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { UploadSimple, FileText, Trash, Lightning, Sparkle, CircleNotch, CheckCircle, Eye } from "@phosphor-icons/react";
import { toast } from "sonner";
import { api, fmtDateTime, PRIO_LABELS, EVENT_TYPES } from "@/lib/api";
import { Loading } from "@/components/Layout";
import DocumentViewer from "@/components/DocumentViewer";

export default function Documents() {
  const qc = useQueryClient();
  const [contactId, setContactId] = useState("");
  const [eventType, setEventType] = useState("");
  const [uploading, setUploading] = useState(false);
  const [analyzingId, setAnalyzingId] = useState(null);
  const [openAnalysis, setOpenAnalysis] = useState({});
  const [viewerDoc, setViewerDoc] = useState(null);
  const fileRef = useRef();

  const { data: documents = [], isLoading } = useQuery({
    queryKey: ["documents"],
    queryFn: async () => (await api.get("/documents")).data,
  });
  const { data: contacts = [] } = useQuery({
    queryKey: ["contacts"],
    queryFn: async () => (await api.get("/contacts")).data,
  });

  const upload = async (file) => {
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      if (contactId) fd.append("contact_id", contactId);
      if (eventType) fd.append("event_type", eventType);
      await api.post("/documents/upload", fd, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      toast.success("Dokument hochgeladen");
      qc.invalidateQueries({ queryKey: ["documents"] });
      qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
    } catch (e) {
      toast.error("Upload fehlgeschlagen");
    } finally {
      setUploading(false);
    }
  };

  const analyzeMut = useMutation({
    mutationFn: async (id) => {
      setAnalyzingId(id);
      try {
        return (await api.post(`/documents/${id}/analyze`)).data;
      } finally {
        setAnalyzingId(null);
      }
    },
    onSuccess: (data, id) => {
      qc.invalidateQueries({ queryKey: ["documents"] });
      setOpenAnalysis((o) => ({ ...o, [id]: true }));
      toast.success("KI-Analyse abgeschlossen");
    },
    onError: () => toast.error("KI-Analyse fehlgeschlagen"),
  });

  const applyMut = useMutation({
    mutationFn: async ({ id, indices }) =>
      (await api.post(`/documents/${id}/apply-suggestions`, indices)).data,
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ["tasks"] });
      qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
      qc.invalidateQueries({ queryKey: ["documents"] });
      toast.success(
        `${data.created_task_ids.length} Aufgabe(n) erstellt · ${data.triggered_rules.length} Regel(n) ausgelöst`
      );
    },
  });

  const delMut = useMutation({
    mutationFn: async (id) => (await api.delete(`/documents/${id}`)).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["documents"] });
      toast.success("Dokument gelöscht");
    },
  });

  if (isLoading) return <Loading />;

  return (
    <div className="p-8 space-y-6 slide-in-up" data-testid="documents-page">
      <div>
        <div className="label-meta mb-2">{documents.length} Dokumente</div>
        <h1 className="font-display font-black text-5xl tracking-tighter">Dokumente.</h1>
        <p className="mt-2 text-neutral-600 text-sm max-w-2xl">
          Lade Dokumente (Arztzeugnisse, Termine, Rechnungen) hoch. Die KI erkennt den Typ und schlägt automatische Folgeaktionen vor.
        </p>
      </div>

      {/* Upload area */}
      <div className="bg-white border border-[var(--border)]" data-testid="upload-section">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-0">
          <div className="md:col-span-1 p-6 border-r border-[var(--border)]">
            <div className="label-meta mb-3">Kontext (optional)</div>
            <div className="space-y-3">
              <select
                value={contactId}
                onChange={(e) => setContactId(e.target.value)}
                className="w-full border border-neutral-300 px-3 py-2 text-sm bg-white"
                data-testid="upload-contact"
              >
                <option value="">Person — automatisch erkennen</option>
                {contacts.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
              <select
                value={eventType}
                onChange={(e) => setEventType(e.target.value)}
                className="w-full border border-neutral-300 px-3 py-2 text-sm bg-white"
                data-testid="upload-event-type"
              >
                <option value="">Ereignis-Typ — automatisch</option>
                {EVENT_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>{t.label}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="md:col-span-2 p-10 flex flex-col items-center justify-center border-dashed border-l-0 text-center">
            <UploadSimple size={32} className="text-neutral-400 mb-3" />
            <div className="font-display font-bold text-xl mb-1">Dokument hochladen</div>
            <p className="text-xs text-neutral-500 mb-4">PDF, JPG, PNG bis 10 MB</p>
            <input
              ref={fileRef}
              type="file"
              className="hidden"
              accept=".pdf,.png,.jpg,.jpeg,.webp"
              onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])}
              data-testid="upload-input"
            />
            <button
              onClick={() => fileRef.current?.click()}
              disabled={uploading}
              className="px-6 py-3 bg-black text-white hover:bg-neutral-800 inline-flex items-center gap-2 disabled:opacity-50"
              data-testid="upload-btn"
            >
              {uploading ? <CircleNotch size={14} className="animate-spin" /> : <UploadSimple size={14} />}
              {uploading ? "Lädt hoch…" : "Datei auswählen"}
            </button>
          </div>
        </div>
      </div>

      {/* Documents list */}
      <div className="bg-white border border-[var(--border)]">
        {documents.length === 0 ? (
          <div className="p-12 text-center label-meta">Noch keine Dokumente hochgeladen.</div>
        ) : (
          documents.map((d) => {
            const contact = contacts.find((c) => c.id === d.contact_id);
            const isOpen = openAnalysis[d.id];
            return (
              <div key={d.id} className="border-b border-[var(--border)] last:border-b-0" data-testid={`doc-${d.id}`}>
                <div className="px-6 py-4 flex items-center gap-4">
                  <FileText size={20} className="text-neutral-500 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <button
                      onClick={() => setViewerDoc(d)}
                      className="font-medium truncate text-left hover:underline"
                      data-testid={`doc-name-${d.id}`}
                    >
                      {d.original_filename}
                    </button>
                    <div className="flex items-center gap-4 mt-1 label-meta">
                      <span>{fmtDateTime(d.created_at)}</span>
                      <span>{(d.size / 1024).toFixed(1)} KB</span>
                      {contact && <span>· Person: {contact.name}</span>}
                      {d.event_type && <span className="text-[var(--primary)]">· {d.event_type}</span>}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setViewerDoc(d)}
                      className="px-3 py-1.5 border border-neutral-300 text-neutral-700 text-xs hover:bg-neutral-100 inline-flex items-center gap-1.5"
                      data-testid={`doc-view-${d.id}`}
                      title="Vorschau"
                    >
                      <Eye size={12} /> Ansehen
                    </button>
                    {d.ai_summary ? (
                      <button
                        onClick={() => setOpenAnalysis((o) => ({ ...o, [d.id]: !o[d.id] }))}
                        className="px-3 py-1.5 border border-[var(--primary)] text-[var(--primary)] text-xs hover:bg-[var(--primary)] hover:text-white inline-flex items-center gap-1.5"
                        data-testid={`doc-show-${d.id}`}
                      >
                        <Sparkle size={12} weight="fill" />
                        {isOpen ? "Verbergen" : "Analyse anzeigen"}
                      </button>
                    ) : (
                      <button
                        onClick={() => analyzeMut.mutate(d.id)}
                        disabled={analyzingId === d.id}
                        className="px-3 py-1.5 border border-black text-black text-xs hover:bg-black hover:text-white inline-flex items-center gap-1.5 disabled:opacity-50"
                        data-testid={`doc-analyze-${d.id}`}
                      >
                        {analyzingId === d.id ? (
                          <CircleNotch size={12} className="animate-spin" />
                        ) : (
                          <Sparkle size={12} />
                        )}
                        {analyzingId === d.id ? "KI analysiert…" : "Mit KI analysieren"}
                      </button>
                    )}
                    <button
                      onClick={() => {
                        if (window.confirm("Dokument löschen?")) delMut.mutate(d.id);
                      }}
                      className="p-1.5 text-neutral-500 hover:text-[var(--danger)]"
                      data-testid={`doc-delete-${d.id}`}
                    >
                      <Trash size={14} />
                    </button>
                  </div>
                </div>

                {isOpen && d.ai_summary && (
                  <div className="bg-[var(--bg)] border-t border-[var(--border)] p-6 slide-in-up">
                    <div className="grid grid-cols-1 md:grid-cols-[1fr_2fr] gap-6">
                      <div>
                        <div className="label-meta mb-2">KI-Analyse</div>
                        <p className="text-sm text-neutral-800 leading-relaxed">{d.ai_summary}</p>
                        {d.event_type && (
                          <div className="mt-3 inline-block border border-black px-2 py-1 font-mono-ui text-[10px] uppercase">
                            {d.event_type}
                          </div>
                        )}
                      </div>
                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <div className="label-meta">Vorgeschlagene Aktionen</div>
                          {(d.ai_suggestions || []).length > 0 && (
                            <button
                              onClick={() => applyMut.mutate({ id: d.id, indices: null })}
                              className="px-3 py-1.5 bg-[var(--primary)] text-white text-xs hover:bg-[var(--primary-hover)] inline-flex items-center gap-1.5"
                              data-testid={`doc-apply-all-${d.id}`}
                            >
                              <Lightning size={12} weight="fill" /> Alle übernehmen
                            </button>
                          )}
                        </div>
                        <div className="space-y-2">
                          {(d.ai_suggestions || []).length === 0 && (
                            <div className="text-xs text-neutral-500">Keine Vorschläge</div>
                          )}
                          {(d.ai_suggestions || []).map((s, i) => (
                            <div key={i} className="border border-[var(--border)] bg-white p-3 flex items-start gap-3" data-testid={`doc-suggestion-${d.id}-${i}`}>
                              <div className="w-1 self-stretch bg-[var(--primary)]" />
                              <div className="flex-1">
                                <div className="text-sm font-medium">{s.title}</div>
                                {s.description && (
                                  <div className="text-xs text-neutral-600 mt-0.5">{s.description}</div>
                                )}
                                <div className="flex items-center gap-3 mt-1 label-meta">
                                  <span>Prio: {PRIO_LABELS[s.priority] || s.priority}</span>
                                  {s.due_in_days != null && <span>in {s.due_in_days} Tagen</span>}
                                </div>
                              </div>
                              <button
                                onClick={() => applyMut.mutate({ id: d.id, indices: [i] })}
                                className="text-[var(--primary)] hover:text-[var(--primary-hover)]"
                                data-testid={`doc-apply-single-${d.id}-${i}`}
                                title="Übernehmen"
                              >
                                <CheckCircle size={20} />
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
      {viewerDoc && <DocumentViewer doc={viewerDoc} onClose={() => setViewerDoc(null)} />}
    </div>
  );
}
