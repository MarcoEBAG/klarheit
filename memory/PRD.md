# Klarheit — Action Flow Manager (PRD)

## Original Problem Statement
> "ich habe viele task, die durch verschiedene auslöser gewisse aktionen auslösen. So zum Beispiel wenn ein Arzteugnis für ein bestimmte Person kommt muss dieses an andere Personen gesendet oder gehandelt werden wie bei einer anderen Person. So sind auch termine oder Aktionen de am laufen sind und ich die übersicht nicht verlieren darf. mach eine Anwendung, die mir hilft nichtz zu vergessen"

Deutsche Anwendung, die hilft Aufgaben/Auslöser/Aktionen rund um Personen zu verwalten, damit nichts vergessen wird.

## User Persona
Single-User mit vielen parallelen administrativen Vorgängen (HR, Office, Pflegekoordination, Selbstständige).

## Core Requirements
- Aufgaben mit Fälligkeit, Priorität, Status, Person, Wiederholung
- Regel-Engine: "Wenn Ereignis X (optional für Person Y) → Aktionen Z"
- Kontaktverwaltung
- Dokumenten-Upload mit KI-Analyse (Claude Sonnet 4.5)
- Kalender-Monatsansicht
- In-App Benachrichtigungen
- Volltext-Suche über alle Entitäten
- Dokumenten-Vorschau (PDF/Bild)
- Deutsche UI

## Tech Stack
- Backend: FastAPI + Motor (MongoDB async)
- Frontend: React 19, React Router, TanStack Query, Sonner, Phosphor Icons, Tailwind
- AI: Claude Sonnet 4.5 via `emergentintegrations`
- Storage: Emergent Object Storage
- Design: Swiss/Brutalist, Cabinet Grotesk + Satoshi

## Implemented Features

### Feb 2026 — Iteration 1 (MVP)
- ✅ Backend API (contacts, tasks, rules, events, documents, notifications, dashboard/stats)
- ✅ Rule engine with contact filter
- ✅ Document upload + AI analyze + apply suggestions
- ✅ Frontend: Dashboard, Aufgaben, Regeln, Kontakte, Dokumente, Kalender, Benachrichtigungen
- ✅ Visual "Wenn → Dann" rule flow builder
- ✅ 100% tested (iteration_1.json)

### Feb 2026 — Iteration 2
- ✅ **Wiederkehrende Aufgaben** (daily/weekly/monthly): beim Abhaken wird automatisch nächste Instanz mit verschobenem Fälligkeitsdatum erstellt
- ✅ **Globale Volltext-Suche** (`/api/search` + Topbar-Suche + `/suche` Ergebnisseite gruppiert nach Tasks/Documents/Contacts/Rules)
- ✅ **Dokumenten-Viewer Modal** (PDF via iframe, Bilder via img, Download-Fallback) — via React Portal in document.body
- ✅ 16/16 Backend-Tests + Frontend-Smoke (iteration_2.json)

### Feb 2026 — Iteration 3
- ✅ **Kommunikations-Tracking**: E-Mails, Anrufe, SMS, WhatsApp, Termine, Briefe — mit Richtung (gesendet/erhalten), Status, Personenzuordnung
- ✅ **Automatische Nachfass-Aufgaben**: Bei Status "Wartet auf Antwort" + Fälligkeit wird Task "Nachfassen: …" auto-erzeugt; bei "Beantwortet" wird Task auto-geschlossen
- ✅ **Dashboard-Stat** "Wartet auf Antwort", **Suche** durchsucht auch Kommunikationseinträge
- ✅ 37/37 Backend-Tests + Frontend-Smoke (iteration_3.json)

## Prioritized Backlog
### P1
- E-Mail-Versand bei "Weiterleiten" (Resend Integration)
- Tägliche Briefing-Mail (Top-Vorgänge des Tages)
- Recurring-Logik für `monthly` mit echter Kalender-Monatslogik (statt 30 Tage Fix-Delta)

### P2
- Multi-User mit Auth (Emergent Google Auth)
- Push-Notifications / Browser-Benachrichtigungen
- Export (CSV / iCal-Feed)
- Drag-and-Drop Upload

### P3
- Mobile PWA
- Mehrsprachigkeit (EN, FR, IT)
- DSGVO-Audit-Log

## Architecture
```
React (3000) ──► /api/* via K8s ingress ──► FastAPI (8001) ──► MongoDB (local)
                                                            └─► Emergent Object Storage
                                                            └─► Claude Sonnet 4.5
```
