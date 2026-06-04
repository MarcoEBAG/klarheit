"""
Klarheit - Task & Rule Engine Management Backend
"""
from fastapi import FastAPI, APIRouter, HTTPException, UploadFile, File, Form, Query, Header
from fastapi.responses import Response
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import uuid
import json
import logging
import requests
from pathlib import Path
from pydantic import BaseModel, Field, ConfigDict
from typing import List, Optional, Any
from datetime import datetime, timezone

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

# --- Config -------------------------------------------------------------
MONGO_URL = os.environ["MONGO_URL"]
DB_NAME = os.environ["DB_NAME"]
EMERGENT_LLM_KEY = os.environ.get("EMERGENT_LLM_KEY")
APP_NAME = os.environ.get("APP_NAME", "klarheit")

# Storage backend: "emergent" (default) or "local"
STORAGE_BACKEND = os.environ.get("STORAGE_BACKEND", "emergent").lower()
STORAGE_URL = "https://integrations.emergentagent.com/objstore/api/v1/storage"
LOCAL_STORAGE_DIR = Path(os.environ.get("LOCAL_STORAGE_DIR", "/data/uploads"))

# LLM backend: "emergent" (default, Claude) or "ollama"
LLM_BACKEND = os.environ.get("LLM_BACKEND", "emergent").lower()
OLLAMA_URL = os.environ.get("OLLAMA_URL", "http://localhost:11434")
OLLAMA_MODEL = os.environ.get("OLLAMA_MODEL", "llama3.1")

# --- DB -----------------------------------------------------------------
client = AsyncIOMotorClient(MONGO_URL)
db = client[DB_NAME]

# --- Logging ------------------------------------------------------------
logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("klarheit")

# --- Storage helpers ----------------------------------------------------
storage_key: Optional[str] = None


def init_storage() -> Optional[str]:
    """Initialize storage. Returns key for emergent, sentinel for local."""
    global storage_key
    if storage_key:
        return storage_key
    if STORAGE_BACKEND == "local":
        LOCAL_STORAGE_DIR.mkdir(parents=True, exist_ok=True)
        storage_key = "local"
        logger.info(f"Local storage initialized at {LOCAL_STORAGE_DIR}")
        return storage_key
    # Emergent default
    if not EMERGENT_LLM_KEY:
        logger.warning("EMERGENT_LLM_KEY not set; storage disabled")
        return None
    try:
        resp = requests.post(
            f"{STORAGE_URL}/init",
            json={"emergent_key": EMERGENT_LLM_KEY},
            timeout=30,
        )
        resp.raise_for_status()
        storage_key = resp.json()["storage_key"]
        logger.info("Emergent object storage initialized")
        return storage_key
    except Exception as exc:
        logger.error(f"Storage init failed: {exc}")
        return None


def put_object(path: str, data: bytes, content_type: str) -> dict:
    key = init_storage()
    if not key:
        raise RuntimeError("Storage not available")
    if STORAGE_BACKEND == "local":
        fp = LOCAL_STORAGE_DIR / path
        fp.parent.mkdir(parents=True, exist_ok=True)
        fp.write_bytes(data)
        # Persist content_type as sidecar
        (fp.with_suffix(fp.suffix + ".ct")).write_text(content_type)
        return {"path": path, "size": len(data), "etag": str(uuid.uuid4())}
    resp = requests.put(
        f"{STORAGE_URL}/objects/{path}",
        headers={"X-Storage-Key": key, "Content-Type": content_type},
        data=data,
        timeout=120,
    )
    resp.raise_for_status()
    return resp.json()


def get_object(path: str) -> tuple[bytes, str]:
    key = init_storage()
    if not key:
        raise RuntimeError("Storage not available")
    if STORAGE_BACKEND == "local":
        fp = LOCAL_STORAGE_DIR / path
        if not fp.exists():
            raise FileNotFoundError(path)
        ct_file = fp.with_suffix(fp.suffix + ".ct")
        ct = ct_file.read_text().strip() if ct_file.exists() else "application/octet-stream"
        return fp.read_bytes(), ct
    resp = requests.get(
        f"{STORAGE_URL}/objects/{path}",
        headers={"X-Storage-Key": key},
        timeout=60,
    )
    resp.raise_for_status()
    return resp.content, resp.headers.get("Content-Type", "application/octet-stream")


# --- Utility ------------------------------------------------------------
def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def new_id() -> str:
    return str(uuid.uuid4())


def strip_id(doc: dict) -> dict:
    doc.pop("_id", None)
    return doc


# --- Models -------------------------------------------------------------
class ContactIn(BaseModel):
    name: str
    role: Optional[str] = ""
    email: Optional[str] = ""
    phone: Optional[str] = ""
    notes: Optional[str] = ""


class Contact(ContactIn):
    id: str
    created_at: str


class TaskIn(BaseModel):
    title: str
    description: Optional[str] = ""
    due_date: Optional[str] = None  # ISO
    priority: str = "normal"  # low | normal | high | critical
    status: str = "open"  # open | in_progress | done
    contact_id: Optional[str] = None
    tags: List[str] = []
    source: Optional[str] = "manual"  # manual | rule | document
    source_ref: Optional[str] = None  # rule_id or document_id
    recurrence: str = "none"  # none | daily | weekly | monthly


class Task(TaskIn):
    id: str
    created_at: str
    updated_at: str
    recurrence_count: int = 0  # how many times has spawned


class RuleAction(BaseModel):
    type: str  # create_task | notify | forward
    params: dict = {}


class RuleIn(BaseModel):
    name: str
    description: Optional[str] = ""
    trigger_event: str  # e.g. "document_received", "appointment_scheduled", "custom"
    trigger_contact_id: Optional[str] = None  # filter by contact
    actions: List[RuleAction] = []
    enabled: bool = True


class Rule(RuleIn):
    id: str
    created_at: str
    last_triggered: Optional[str] = None
    trigger_count: int = 0


class EventIn(BaseModel):
    type: str
    contact_id: Optional[str] = None
    document_id: Optional[str] = None
    description: Optional[str] = ""
    metadata: dict = {}


class Event(EventIn):
    id: str
    created_at: str
    triggered_rules: List[str] = []
    created_tasks: List[str] = []


class DocumentMeta(BaseModel):
    id: str
    original_filename: str
    storage_path: str
    content_type: str
    size: int
    contact_id: Optional[str] = None
    event_type: Optional[str] = None
    ai_summary: Optional[str] = None
    ai_suggestions: Optional[List[dict]] = None
    created_at: str


class CommunicationIn(BaseModel):
    channel: str  # email | call | sms | whatsapp | meeting | letter
    direction: str  # outgoing | incoming
    contact_id: Optional[str] = None
    subject: Optional[str] = ""
    notes: Optional[str] = ""
    occurred_at: Optional[str] = None  # ISO; defaults to now
    status: str = "awaiting_response"  # awaiting_response | responded | closed | info
    follow_up_date: Optional[str] = None  # ISO
    linked_document_ids: List[str] = []


class Communication(CommunicationIn):
    id: str
    created_at: str
    updated_at: str
    follow_up_task_id: Optional[str] = None
    responded_at: Optional[str] = None


# --- App ----------------------------------------------------------------
app = FastAPI(title="Klarheit API")
api = APIRouter(prefix="/api")


@app.on_event("startup")
async def startup() -> None:
    init_storage()


@app.on_event("shutdown")
async def shutdown() -> None:
    client.close()


# --- Health -------------------------------------------------------------
@api.get("/")
async def root():
    return {"app": "Klarheit", "status": "ok"}


# --- Contacts -----------------------------------------------------------
@api.get("/contacts", response_model=List[Contact])
async def list_contacts():
    docs = await db.contacts.find({}, {"_id": 0}).sort("name", 1).to_list(1000)
    return docs


@api.post("/contacts", response_model=Contact)
async def create_contact(payload: ContactIn):
    doc = payload.model_dump()
    doc["id"] = new_id()
    doc["created_at"] = now_iso()
    await db.contacts.insert_one(doc)
    return strip_id(doc)


@api.put("/contacts/{cid}", response_model=Contact)
async def update_contact(cid: str, payload: ContactIn):
    update = payload.model_dump()
    res = await db.contacts.find_one_and_update(
        {"id": cid}, {"$set": update}, return_document=True
    )
    if not res:
        raise HTTPException(404, "Contact not found")
    doc = await db.contacts.find_one({"id": cid}, {"_id": 0})
    return doc


@api.delete("/contacts/{cid}")
async def delete_contact(cid: str):
    res = await db.contacts.delete_one({"id": cid})
    if res.deleted_count == 0:
        raise HTTPException(404, "Contact not found")
    return {"ok": True}


# --- Tasks --------------------------------------------------------------
@api.get("/tasks", response_model=List[Task])
async def list_tasks(status: Optional[str] = None, contact_id: Optional[str] = None):
    q: dict = {}
    if status:
        q["status"] = status
    if contact_id:
        q["contact_id"] = contact_id
    docs = await db.tasks.find(q, {"_id": 0}).sort("created_at", -1).to_list(1000)
    return docs


@api.post("/tasks", response_model=Task)
async def create_task(payload: TaskIn):
    doc = payload.model_dump()
    doc["id"] = new_id()
    doc["created_at"] = now_iso()
    doc["updated_at"] = doc["created_at"]
    doc.setdefault("recurrence_count", 0)
    await db.tasks.insert_one(doc)
    return strip_id(doc)


@api.put("/tasks/{tid}", response_model=Task)
async def update_task(tid: str, payload: TaskIn):
    update = payload.model_dump()
    update["updated_at"] = now_iso()
    res = await db.tasks.update_one({"id": tid}, {"$set": update})
    if res.matched_count == 0:
        raise HTTPException(404, "Task not found")
    doc = await db.tasks.find_one({"id": tid}, {"_id": 0})
    return doc


@api.patch("/tasks/{tid}/status")
async def patch_task_status(tid: str, status: str = Query(...)):
    task = await db.tasks.find_one({"id": tid}, {"_id": 0})
    if not task:
        raise HTTPException(404, "Task not found")
    await db.tasks.update_one(
        {"id": tid}, {"$set": {"status": status, "updated_at": now_iso()}}
    )
    spawned_id = None
    # If task is being completed and has recurrence, spawn the next instance
    if status == "done" and task.get("recurrence") and task["recurrence"] != "none":
        spawned_id = await _spawn_next_recurrence(task)
    return {"ok": True, "status": status, "spawned_task_id": spawned_id}


async def _spawn_next_recurrence(task: dict) -> Optional[str]:
    """Create the next instance of a recurring task and bump recurrence_count."""
    from datetime import timedelta
    recurrence = task.get("recurrence", "none")
    if recurrence == "none":
        return None
    # Base the new due_date on the previous due_date if any, else now
    base = None
    if task.get("due_date"):
        try:
            base = datetime.fromisoformat(task["due_date"].replace("Z", "+00:00"))
        except Exception:
            base = None
    if base is None:
        base = datetime.now(timezone.utc)
    delta_map = {"daily": timedelta(days=1), "weekly": timedelta(weeks=1), "monthly": timedelta(days=30)}
    new_due = base + delta_map.get(recurrence, timedelta(days=1))
    new_task = {
        "id": new_id(),
        "title": task["title"],
        "description": task.get("description", ""),
        "due_date": new_due.isoformat(),
        "priority": task.get("priority", "normal"),
        "status": "open",
        "contact_id": task.get("contact_id"),
        "tags": task.get("tags", []),
        "source": task.get("source", "manual"),
        "source_ref": task.get("source_ref"),
        "recurrence": recurrence,
        "recurrence_count": (task.get("recurrence_count") or 0) + 1,
        "created_at": now_iso(),
        "updated_at": now_iso(),
    }
    await db.tasks.insert_one(new_task)
    return new_task["id"]


@api.delete("/tasks/{tid}")
async def delete_task(tid: str):
    res = await db.tasks.delete_one({"id": tid})
    if res.deleted_count == 0:
        raise HTTPException(404, "Task not found")
    return {"ok": True}


# --- Rules --------------------------------------------------------------
@api.get("/rules", response_model=List[Rule])
async def list_rules():
    docs = await db.rules.find({}, {"_id": 0}).sort("created_at", -1).to_list(1000)
    return docs


@api.post("/rules", response_model=Rule)
async def create_rule(payload: RuleIn):
    doc = payload.model_dump()
    doc["id"] = new_id()
    doc["created_at"] = now_iso()
    doc["last_triggered"] = None
    doc["trigger_count"] = 0
    await db.rules.insert_one(doc)
    return strip_id(doc)


@api.put("/rules/{rid}", response_model=Rule)
async def update_rule(rid: str, payload: RuleIn):
    res = await db.rules.update_one({"id": rid}, {"$set": payload.model_dump()})
    if res.matched_count == 0:
        raise HTTPException(404, "Rule not found")
    doc = await db.rules.find_one({"id": rid}, {"_id": 0})
    return doc


@api.delete("/rules/{rid}")
async def delete_rule(rid: str):
    res = await db.rules.delete_one({"id": rid})
    if res.deleted_count == 0:
        raise HTTPException(404, "Rule not found")
    return {"ok": True}


# --- Events: Trigger the Engine -----------------------------------------
async def _execute_rule_actions(rule: dict, event: dict) -> List[str]:
    """Returns list of created task IDs."""
    created_tasks: List[str] = []
    contact_id = event.get("contact_id")
    for action in rule.get("actions", []):
        atype = action.get("type")
        params = action.get("params", {}) or {}
        if atype == "create_task":
            task_doc = {
                "id": new_id(),
                "title": params.get("title") or f"Aktion: {rule.get('name')}",
                "description": params.get("description") or event.get("description", ""),
                "due_date": params.get("due_date"),
                "priority": params.get("priority", "normal"),
                "status": "open",
                "contact_id": params.get("contact_id") or contact_id,
                "tags": params.get("tags", []),
                "source": "rule",
                "source_ref": rule["id"],
                "created_at": now_iso(),
                "updated_at": now_iso(),
            }
            await db.tasks.insert_one(task_doc)
            created_tasks.append(task_doc["id"])
        elif atype == "notify":
            await db.notifications.insert_one({
                "id": new_id(),
                "message": params.get("message") or f"Regel '{rule.get('name')}' ausgelöst",
                "rule_id": rule["id"],
                "event_id": event["id"],
                "read": False,
                "created_at": now_iso(),
            })
        elif atype == "forward":
            # Create a task that represents the forwarding action
            target_contact = params.get("contact_id")
            task_doc = {
                "id": new_id(),
                "title": params.get("title") or "Weiterleiten an Empfänger",
                "description": params.get("note", "")
                + (f"\nDokument: {event.get('document_id')}" if event.get('document_id') else ""),
                "due_date": params.get("due_date"),
                "priority": params.get("priority", "high"),
                "status": "open",
                "contact_id": target_contact,
                "tags": ["weiterleitung"],
                "source": "rule",
                "source_ref": rule["id"],
                "created_at": now_iso(),
                "updated_at": now_iso(),
            }
            await db.tasks.insert_one(task_doc)
            created_tasks.append(task_doc["id"])
    return created_tasks


async def _match_and_fire(event: dict) -> tuple[List[str], List[str]]:
    rules = await db.rules.find(
        {"enabled": True, "trigger_event": event["type"]}, {"_id": 0}
    ).to_list(500)
    triggered, all_tasks = [], []
    for r in rules:
        # Filter by contact if rule specifies one
        if r.get("trigger_contact_id") and r["trigger_contact_id"] != event.get("contact_id"):
            continue
        tasks = await _execute_rule_actions(r, event)
        triggered.append(r["id"])
        all_tasks.extend(tasks)
        await db.rules.update_one(
            {"id": r["id"]},
            {"$set": {"last_triggered": now_iso()}, "$inc": {"trigger_count": 1}},
        )
    return triggered, all_tasks


@api.post("/events", response_model=Event)
async def create_event(payload: EventIn):
    doc = payload.model_dump()
    doc["id"] = new_id()
    doc["created_at"] = now_iso()
    triggered, created_tasks = await _match_and_fire(doc)
    doc["triggered_rules"] = triggered
    doc["created_tasks"] = created_tasks
    await db.events.insert_one(doc)
    return strip_id(doc)


@api.get("/events", response_model=List[Event])
async def list_events(limit: int = 100):
    docs = await db.events.find({}, {"_id": 0}).sort("created_at", -1).to_list(limit)
    return docs


# --- Documents ----------------------------------------------------------
@api.post("/documents/upload")
async def upload_document(
    file: UploadFile = File(...),
    contact_id: Optional[str] = Form(None),
    event_type: Optional[str] = Form(None),
):
    ext = file.filename.rsplit(".", 1)[-1].lower() if "." in file.filename else "bin"
    path = f"{APP_NAME}/uploads/single/{uuid.uuid4()}.{ext}"
    data = await file.read()
    try:
        result = put_object(path, data, file.content_type or "application/octet-stream")
    except Exception as e:
        raise HTTPException(500, f"Upload failed: {e}")
    doc = {
        "id": new_id(),
        "original_filename": file.filename,
        "storage_path": result["path"],
        "content_type": file.content_type or "application/octet-stream",
        "size": result.get("size", len(data)),
        "contact_id": contact_id,
        "event_type": event_type,
        "ai_summary": None,
        "ai_suggestions": None,
        "is_deleted": False,
        "created_at": now_iso(),
    }
    await db.documents.insert_one(doc)
    return strip_id(doc)


@api.get("/documents", response_model=List[DocumentMeta])
async def list_documents():
    docs = await db.documents.find(
        {"is_deleted": False}, {"_id": 0}
    ).sort("created_at", -1).to_list(500)
    return docs


@api.get("/documents/{doc_id}/download")
async def download_document(doc_id: str):
    rec = await db.documents.find_one({"id": doc_id, "is_deleted": False})
    if not rec:
        raise HTTPException(404, "Document not found")
    try:
        data, ct = get_object(rec["storage_path"])
    except Exception as e:
        raise HTTPException(500, f"Download failed: {e}")
    return Response(content=data, media_type=rec.get("content_type", ct))


@api.delete("/documents/{doc_id}")
async def delete_document(doc_id: str):
    res = await db.documents.update_one({"id": doc_id}, {"$set": {"is_deleted": True}})
    if res.matched_count == 0:
        raise HTTPException(404, "Document not found")
    return {"ok": True}


# --- AI Analyze ---------------------------------------------------------
@api.post("/documents/{doc_id}/analyze")
async def analyze_document(doc_id: str):
    rec = await db.documents.find_one({"id": doc_id, "is_deleted": False}, {"_id": 0})
    if not rec:
        raise HTTPException(404, "Document not found")
    if LLM_BACKEND == "emergent" and not EMERGENT_LLM_KEY:
        raise HTTPException(500, "LLM key not configured")

    contacts = await db.contacts.find({}, {"_id": 0, "id": 1, "name": 1, "role": 1}).to_list(500)
    rules = await db.rules.find(
        {"enabled": True}, {"_id": 0, "id": 1, "name": 1, "trigger_event": 1, "trigger_contact_id": 1}
    ).to_list(500)

    # Build prompt
    contacts_str = "\n".join([f"- {c['name']} (id={c['id']}, role={c.get('role','')})" for c in contacts]) or "Keine"
    rules_str = "\n".join([f"- {r['name']} (trigger={r['trigger_event']})" for r in rules]) or "Keine"

    sys_msg = (
        "Du bist ein Assistent für ein Aufgaben- und Workflow-Management-System auf Deutsch. "
        "Der Benutzer lädt Dokumente hoch (z.B. Arztzeugnisse, Rechnungen, Termine, Verträge). "
        "Deine Aufgabe: 1) Erkenne den Dokumenttyp und das Ereignis (event_type). "
        "2) Identifiziere die betroffene Person aus der Kontaktliste (falls möglich). "
        "3) Schlage konkrete Folge-Aktionen vor (Aufgaben mit Titel, Priorität, Fristen). "
        "Antworte AUSSCHLIESSLICH als valides JSON ohne Markdown-Codefences, im Format: "
        '{"event_type": "string z.B. arztzeugnis_eingegangen|termin_vereinbart|rechnung_eingegangen|sonstiges", '
        '"summary": "kurze Zusammenfassung in 1-2 Sätzen", '
        '"detected_contact_id": "id aus Kontaktliste oder null", '
        '"suggested_actions": [{"title":"...","priority":"low|normal|high|critical","due_in_days":3,"description":"...","contact_id":"id oder null"}]}'
    )

    user_text = (
        f"Dokument-Dateiname: {rec['original_filename']}\n"
        f"Dokumenttyp: {rec['content_type']}\n\n"
        f"Bekannte Kontakte:\n{contacts_str}\n\n"
        f"Aktive Regeln (zur Kontextinfo):\n{rules_str}\n\n"
        f"Hinweis: Du hast keinen direkten Zugriff auf den Dokumentinhalt. Leite den Typ "
        f"aus dem Dateinamen und plausiblen Annahmen ab. Wenn der Name auf 'Arztzeugnis', 'AU', "
        f"'Krankschreibung' hindeutet → event_type='arztzeugnis_eingegangen'. "
        f"Antworte NUR mit dem JSON."
    )

    try:
        if LLM_BACKEND == "ollama":
            # Local Ollama call
            ollama_resp = requests.post(
                f"{OLLAMA_URL}/api/chat",
                json={
                    "model": OLLAMA_MODEL,
                    "messages": [
                        {"role": "system", "content": sys_msg},
                        {"role": "user", "content": user_text},
                    ],
                    "stream": False,
                    "format": "json",
                    "options": {"temperature": 0.2},
                },
                timeout=120,
            )
            ollama_resp.raise_for_status()
            raw = ollama_resp.json().get("message", {}).get("content", "")
        else:
            from emergentintegrations.llm.chat import LlmChat, UserMessage
            chat = LlmChat(
                api_key=EMERGENT_LLM_KEY,
                session_id=f"analyze-{doc_id}",
                system_message=sys_msg,
            ).with_model("anthropic", "claude-sonnet-4-5-20250929")
            raw = await chat.send_message(UserMessage(text=user_text))
        # Strip potential code fences
        clean = raw.strip()
        if clean.startswith("```"):
            clean = clean.strip("`")
            if clean.startswith("json"):
                clean = clean[4:].strip()
        analysis = json.loads(clean)
    except Exception as e:
        logger.exception("AI analyze failed")
        raise HTTPException(500, f"AI analyse fehlgeschlagen: {e}")

    # Persist analysis
    await db.documents.update_one(
        {"id": doc_id},
        {"$set": {
            "ai_summary": analysis.get("summary"),
            "ai_suggestions": analysis.get("suggested_actions", []),
            "event_type": analysis.get("event_type") or rec.get("event_type"),
            "contact_id": analysis.get("detected_contact_id") or rec.get("contact_id"),
        }},
    )
    return analysis


@api.post("/documents/{doc_id}/apply-suggestions")
async def apply_suggestions(doc_id: str, indices: List[int] = None):
    rec = await db.documents.find_one({"id": doc_id, "is_deleted": False}, {"_id": 0})
    if not rec:
        raise HTTPException(404, "Document not found")
    suggestions = rec.get("ai_suggestions") or []
    if indices is None:
        indices = list(range(len(suggestions)))
    created = []
    from datetime import timedelta
    for i in indices:
        if i < 0 or i >= len(suggestions):
            continue
        s = suggestions[i]
        due = None
        if s.get("due_in_days") is not None:
            try:
                due = (datetime.now(timezone.utc) + timedelta(days=int(s["due_in_days"]))).isoformat()
            except Exception:
                due = None
        t = {
            "id": new_id(),
            "title": s.get("title", "Aufgabe"),
            "description": s.get("description", ""),
            "due_date": due,
            "priority": s.get("priority", "normal"),
            "status": "open",
            "contact_id": s.get("contact_id") or rec.get("contact_id"),
            "tags": ["ki-vorschlag"],
            "source": "document",
            "source_ref": doc_id,
            "created_at": now_iso(),
            "updated_at": now_iso(),
        }
        await db.tasks.insert_one(t)
        created.append(t["id"])

    # Fire event for the rule engine too
    event_doc = {
        "id": new_id(),
        "type": rec.get("event_type") or "document_received",
        "contact_id": rec.get("contact_id"),
        "document_id": doc_id,
        "description": rec.get("ai_summary") or rec.get("original_filename"),
        "metadata": {"source": "ai_suggestions"},
        "created_at": now_iso(),
    }
    triggered, more_tasks = await _match_and_fire(event_doc)
    event_doc["triggered_rules"] = triggered
    event_doc["created_tasks"] = created + more_tasks
    await db.events.insert_one(event_doc)

    return {"created_task_ids": created + more_tasks, "triggered_rules": triggered}


# --- Notifications ------------------------------------------------------
@api.get("/notifications")
async def list_notifications(unread_only: bool = False):
    q: dict = {}
    if unread_only:
        q["read"] = False
    docs = await db.notifications.find(q, {"_id": 0}).sort("created_at", -1).to_list(200)
    return docs


@api.post("/notifications/{nid}/read")
async def mark_notification_read(nid: str):
    res = await db.notifications.update_one({"id": nid}, {"$set": {"read": True}})
    if res.matched_count == 0:
        raise HTTPException(404, "Notification not found")
    return {"ok": True}


@api.post("/notifications/read-all")
async def mark_all_read():
    await db.notifications.update_many({"read": False}, {"$set": {"read": True}})
    return {"ok": True}


# --- Dashboard ----------------------------------------------------------
@api.get("/dashboard/stats")
async def dashboard_stats():
    now = datetime.now(timezone.utc).isoformat()
    open_count = await db.tasks.count_documents({"status": "open"})
    in_progress = await db.tasks.count_documents({"status": "in_progress"})
    done_count = await db.tasks.count_documents({"status": "done"})
    overdue = await db.tasks.count_documents({
        "status": {"$ne": "done"},
        "due_date": {"$ne": None, "$lt": now},
    })
    contacts_count = await db.contacts.count_documents({})
    rules_count = await db.rules.count_documents({"enabled": True})
    docs_count = await db.documents.count_documents({"is_deleted": False})
    unread_notif = await db.notifications.count_documents({"read": False})
    awaiting_count = await db.communications.count_documents({"status": "awaiting_response"})

    upcoming = await db.tasks.find(
        {"status": {"$ne": "done"}, "due_date": {"$ne": None, "$gte": now}},
        {"_id": 0},
    ).sort("due_date", 1).to_list(5)

    overdue_list = await db.tasks.find(
        {"status": {"$ne": "done"}, "due_date": {"$ne": None, "$lt": now}},
        {"_id": 0},
    ).sort("due_date", 1).to_list(5)

    recent_events = await db.events.find({}, {"_id": 0}).sort("created_at", -1).to_list(5)

    return {
        "tasks": {
            "open": open_count,
            "in_progress": in_progress,
            "done": done_count,
            "overdue": overdue,
        },
        "contacts": contacts_count,
        "rules": rules_count,
        "documents": docs_count,
        "unread_notifications": unread_notif,
        "awaiting_responses": awaiting_count,
        "upcoming_tasks": upcoming,
        "overdue_tasks": overdue_list,
        "recent_events": recent_events,
    }


# --- Communications (E-Mail/Anrufe/Nachrichten tracken) -----------------
@api.get("/communications", response_model=List[Communication])
async def list_communications(
    contact_id: Optional[str] = None,
    status: Optional[str] = None,
    channel: Optional[str] = None,
):
    q: dict = {}
    if contact_id:
        q["contact_id"] = contact_id
    if status:
        q["status"] = status
    if channel:
        q["channel"] = channel
    docs = await db.communications.find(q, {"_id": 0}).sort("occurred_at", -1).to_list(500)
    return docs


@api.post("/communications", response_model=Communication)
async def create_communication(payload: CommunicationIn):
    doc = payload.model_dump()
    doc["id"] = new_id()
    doc["created_at"] = now_iso()
    doc["updated_at"] = doc["created_at"]
    doc["responded_at"] = None
    doc["follow_up_task_id"] = None
    if not doc.get("occurred_at"):
        doc["occurred_at"] = doc["created_at"]

    # If awaiting response AND follow_up_date set → create a linked task
    if doc["status"] == "awaiting_response" and doc.get("follow_up_date"):
        channel_label = {
            "email": "E-Mail", "call": "Anruf", "sms": "SMS",
            "whatsapp": "WhatsApp", "meeting": "Termin", "letter": "Brief"
        }.get(doc["channel"], doc["channel"])
        subject = doc.get("subject") or "(ohne Betreff)"
        task = {
            "id": new_id(),
            "title": f"Nachfassen: {channel_label} — {subject}",
            "description": doc.get("notes", ""),
            "due_date": doc["follow_up_date"],
            "priority": "normal",
            "status": "open",
            "contact_id": doc.get("contact_id"),
            "tags": ["nachfassen", doc["channel"]],
            "source": "communication",
            "source_ref": doc["id"],
            "recurrence": "none",
            "recurrence_count": 0,
            "created_at": now_iso(),
            "updated_at": now_iso(),
        }
        await db.tasks.insert_one(task)
        doc["follow_up_task_id"] = task["id"]

    await db.communications.insert_one(doc)
    return strip_id(doc)


@api.put("/communications/{cid}", response_model=Communication)
async def update_communication(cid: str, payload: CommunicationIn):
    existing = await db.communications.find_one({"id": cid}, {"_id": 0})
    if not existing:
        raise HTTPException(404, "Communication not found")
    update = payload.model_dump()
    update["updated_at"] = now_iso()
    # Preserve immutable fields
    update["responded_at"] = existing.get("responded_at")
    update["follow_up_task_id"] = existing.get("follow_up_task_id")
    await db.communications.update_one({"id": cid}, {"$set": update})
    doc = await db.communications.find_one({"id": cid}, {"_id": 0})
    return doc


@api.post("/communications/{cid}/respond")
async def mark_communication_responded(cid: str):
    existing = await db.communications.find_one({"id": cid}, {"_id": 0})
    if not existing:
        raise HTTPException(404, "Communication not found")
    await db.communications.update_one(
        {"id": cid},
        {"$set": {
            "status": "responded",
            "responded_at": now_iso(),
            "updated_at": now_iso(),
        }},
    )
    # Auto-close the linked follow-up task if any
    if existing.get("follow_up_task_id"):
        await db.tasks.update_one(
            {"id": existing["follow_up_task_id"]},
            {"$set": {"status": "done", "updated_at": now_iso()}},
        )
    return {"ok": True}


@api.delete("/communications/{cid}")
async def delete_communication(cid: str):
    existing = await db.communications.find_one({"id": cid}, {"_id": 0})
    if not existing:
        raise HTTPException(404, "Communication not found")
    await db.communications.delete_one({"id": cid})
    # Also remove the linked follow-up task (if still open and untouched)
    if existing.get("follow_up_task_id"):
        await db.tasks.delete_one({"id": existing["follow_up_task_id"], "status": "open"})
    return {"ok": True}


# --- Search ----------------------------------------------------------
@api.get("/search")
async def search(q: str = Query(..., min_length=1)):
    pattern = {"$regex": q.strip(), "$options": "i"}
    task_filter = {"$or": [
        {"title": pattern}, {"description": pattern}, {"tags": pattern}
    ]}
    doc_filter = {
        "is_deleted": False,
        "$or": [
            {"original_filename": pattern},
            {"ai_summary": pattern},
            {"event_type": pattern},
        ],
    }
    contact_filter = {"$or": [
        {"name": pattern}, {"role": pattern}, {"email": pattern}, {"notes": pattern}
    ]}
    rule_filter = {"$or": [{"name": pattern}, {"description": pattern}]}
    comm_filter = {"$or": [{"subject": pattern}, {"notes": pattern}, {"channel": pattern}]}
    tasks = await db.tasks.find(task_filter, {"_id": 0}).limit(50).to_list(50)
    docs = await db.documents.find(doc_filter, {"_id": 0}).limit(50).to_list(50)
    contacts = await db.contacts.find(contact_filter, {"_id": 0}).limit(50).to_list(50)
    rules = await db.rules.find(rule_filter, {"_id": 0}).limit(50).to_list(50)
    communications = await db.communications.find(comm_filter, {"_id": 0}).limit(50).to_list(50)
    return {"query": q, "tasks": tasks, "documents": docs, "contacts": contacts, "rules": rules, "communications": communications}


# --- Mount --------------------------------------------------------------
app.include_router(api)
app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get("CORS_ORIGINS", "*").split(","),
    allow_methods=["*"],
    allow_headers=["*"],
)
