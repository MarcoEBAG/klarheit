# Klarheit — Action Flow Manager (PRD)

## Original Problem Statement
> "ich habe viele task, die durch verschiedene auslöser gewisse aktionen auslösen. So zum Beispiel wenn ein Arzteugnis für ein bestimmte Person kommt muss dieses an andere Personen gesendet oder gehandelt werden wie bei einer anderen Person. So sind auch termine oder Aktionen de am laufen sind und ich die übersicht nicht verlieren darf. mach eine Anwendung, die mir hilft nichtz zu vergessen"

Eine deutsche Anwendung, die hilft, Aufgaben/Auslöser/Aktionen rund um Personen (z.B. eingehendes Arztzeugnis → Aufgabe an HR) zu verwalten, damit nichts vergessen wird.

## User Persona
- **Single-User**: Person mit vielen parallelen administrativen Vorgängen (HR-Manager, Office Manager, Selbstständige, Pflegekoordination).
- Möchte den Überblick über laufende Vorgänge, Fristen, ausgelöste Aktionen behalten.

## Core Requirements
- Aufgaben mit Fälligkeit, Priorität, Status, Person-Zuordnung
- Regel-Engine: "Wenn Ereignis X (optional für Person Y) → Aktionen Z" (Aufgabe erstellen / Weiterleiten / Benachrichtigen)
- Kontaktverwaltung
- Dokumenten-Upload (Object Storage) mit KI-Analyse (Claude Sonnet 4.5) zur Erkennung von Ereignistyp und Vorschlag von Folgeaktionen
- Kalender-Monatsansicht der fälligen Aufgaben
- In-App Benachrichtigungen
- Aktivitäts-Feed
- Komplett deutsche UI

## Tech Stack
- **Backend**: FastAPI + Motor (MongoDB async)
- **Frontend**: React 19, React Router, TanStack Query, Sonner, Phosphor Icons, Tailwind
- **AI**: Claude Sonnet 4.5 via `emergentintegrations` (Universal LLM Key)
- **Storage**: Emergent Object Storage
- **Design**: Swiss/Brutalist, Cabinet Grotesk + Satoshi, Klein Blue (#0026FF), Signal Red (#FF3333)

## Implemented Features (Feb 2026 — Initial Build)
- ✅ Backend API (`/api/contacts`, `/tasks`, `/rules`, `/events`, `/documents`, `/notifications`, `/dashboard/stats`)
- ✅ Rule engine: matches events to enabled rules (with contact filter), executes actions atomically
- ✅ Document upload via Emergent Object Storage + AI analyze (Claude Sonnet 4.5) + apply suggestions
- ✅ Frontend pages: Dashboard, Aufgaben, Regeln, Kontakte, Dokumente, Kalender, Benachrichtigungen
- ✅ Visual "Wenn → Dann" rule flow builder
- ✅ Test-Trigger button to fire rules manually
- ✅ Tested 100% backend + frontend (iteration_1.json)

## Prioritized Backlog
### P1
- E-Mail-Versand bei "Weiterleiten"-Aktion (Resend Integration) — aktuell wird nur eine Folgeaufgabe erstellt
- Wiederkehrende Aufgaben (täglich/wöchentlich/monatlich)
- Volltext-Suche über Aufgaben und Dokumente

### P2
- PDF-Inhalt direkt im Browser anzeigen (Document Viewer)
- Multi-User mit Auth (Emergent Google Auth)
- Push-Notifications / Browser-Benachrichtigungen
- Export-Funktionen (CSV / iCal-Feed für Kalender)
- Drag-and-Drop Document Upload

### P3
- Mobile App (PWA / React Native)
- Mehrsprachigkeit (EN, FR, IT)
- Audit-Log für DSGVO-Konformität

## Architecture
```
React (port 3000) ──► /api/* via Kubernetes ingress ──► FastAPI (port 8001) ──► MongoDB (local)
                                                                            └─► Emergent Object Storage
                                                                            └─► Claude Sonnet 4.5 (emergentintegrations)
```
