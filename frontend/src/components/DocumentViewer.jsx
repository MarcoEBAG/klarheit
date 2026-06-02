import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { X, DownloadSimple, CircleNotch } from "@phosphor-icons/react";
import { api, API, fmtDateTime } from "@/lib/api";

/**
 * Modal viewer for a document: PDFs embed via iframe, images via img tag.
 * Fetches the document blob through /api/documents/{id}/download (single-user, no auth).
 */
export default function DocumentViewer({ doc, onClose }) {
  const [blobUrl, setBlobUrl] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    let createdUrl = null;
    async function load() {
      if (!doc) return;
      setLoading(true);
      setError(null);
      try {
        const resp = await api.get(`/documents/${doc.id}/download`, {
          responseType: "blob",
        });
        if (cancelled) return;
        createdUrl = URL.createObjectURL(resp.data);
        setBlobUrl(createdUrl);
      } catch (e) {
        if (!cancelled) setError("Datei konnte nicht geladen werden");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [doc]);

  if (!doc) return null;

  const ct = doc.content_type || "";
  const isPdf = ct.includes("pdf") || doc.original_filename?.toLowerCase().endsWith(".pdf");
  const isImage = ct.startsWith("image/");

  const downloadFile = () => {
    if (!blobUrl) return;
    const a = document.createElement("a");
    a.href = blobUrl;
    a.download = doc.original_filename;
    a.click();
  };

  return createPortal(
    <div
      className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-6"
      onClick={onClose}
      data-testid="doc-viewer"
    >
      <div
        className="bg-white w-full max-w-5xl h-[90vh] flex flex-col border border-[var(--border)]"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-center justify-between px-6 py-4 border-b border-[var(--border)]">
          <div className="min-w-0">
            <div className="font-display font-bold text-lg truncate" data-testid="viewer-title">
              {doc.original_filename}
            </div>
            <div className="label-meta mt-1">
              {fmtDateTime(doc.created_at)} · {(doc.size / 1024).toFixed(1)} KB · {ct || "unbekannter Typ"}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={downloadFile}
              disabled={!blobUrl}
              className="px-3 py-2 border border-neutral-300 hover:bg-neutral-100 inline-flex items-center gap-2 text-xs disabled:opacity-50"
              data-testid="viewer-download"
            >
              <DownloadSimple size={14} /> Herunterladen
            </button>
            <button
              onClick={onClose}
              className="p-2 text-neutral-500 hover:text-black"
              data-testid="viewer-close"
            >
              <X size={20} />
            </button>
          </div>
        </header>

        <div className="flex-1 overflow-auto bg-[var(--bg)]">
          {loading && (
            <div className="h-full flex items-center justify-center gap-2 text-neutral-500">
              <CircleNotch size={20} className="animate-spin" />
              <span className="label-meta">Datei wird geladen…</span>
            </div>
          )}
          {error && (
            <div className="h-full flex items-center justify-center label-meta text-[var(--danger)]">{error}</div>
          )}
          {!loading && !error && blobUrl && isPdf && (
            <iframe
              src={blobUrl}
              title={doc.original_filename}
              className="w-full h-full border-0 bg-white"
              data-testid="viewer-pdf"
            />
          )}
          {!loading && !error && blobUrl && isImage && (
            <div className="h-full flex items-center justify-center p-6">
              <img
                src={blobUrl}
                alt={doc.original_filename}
                className="max-w-full max-h-full object-contain"
                data-testid="viewer-image"
              />
            </div>
          )}
          {!loading && !error && blobUrl && !isPdf && !isImage && (
            <div className="h-full flex flex-col items-center justify-center gap-3 text-neutral-600">
              <div className="label-meta">Vorschau nicht verfügbar</div>
              <button
                onClick={downloadFile}
                className="px-4 py-2 bg-black text-white text-sm hover:bg-neutral-800 inline-flex items-center gap-2"
              >
                <DownloadSimple size={14} /> Datei herunterladen
              </button>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
