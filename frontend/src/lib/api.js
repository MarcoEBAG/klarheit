import axios from "axios";

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
export const API = `${BACKEND_URL}/api`;

export const api = axios.create({
  baseURL: API,
  headers: { "Content-Type": "application/json" },
});

export const fmtDate = (iso) => {
  if (!iso) return "—";
  try {
    const d = new Date(iso);
    return d.toLocaleDateString("de-DE", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
  } catch {
    return "—";
  }
};

export const fmtDateTime = (iso) => {
  if (!iso) return "—";
  try {
    const d = new Date(iso);
    return d.toLocaleString("de-DE", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "—";
  }
};

export const isOverdue = (iso) => {
  if (!iso) return false;
  return new Date(iso).getTime() < Date.now();
};

export const PRIO_LABELS = {
  low: "Niedrig",
  normal: "Normal",
  high: "Hoch",
  critical: "Kritisch",
};

export const STATUS_LABELS = {
  open: "Offen",
  in_progress: "In Arbeit",
  done: "Erledigt",
};

export const EVENT_TYPES = [
  { value: "arztzeugnis_eingegangen", label: "Arztzeugnis eingegangen" },
  { value: "termin_vereinbart", label: "Termin vereinbart" },
  { value: "rechnung_eingegangen", label: "Rechnung eingegangen" },
  { value: "vertrag_eingegangen", label: "Vertrag eingegangen" },
  { value: "document_received", label: "Dokument eingegangen (generisch)" },
  { value: "sonstiges", label: "Sonstiges" },
];
