"""Klarheit backend API tests."""
import os
import io
import time
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "https://action-flow-manager.preview.emergentagent.com").rstrip("/")
API = f"{BASE_URL}/api"


@pytest.fixture(scope="session")
def s():
    return requests.Session()


# ---- Health ----
def test_health(s):
    r = s.get(f"{API}/")
    assert r.status_code == 200
    j = r.json()
    assert j.get("app") == "Klarheit"
    assert j.get("status") == "ok"


# ---- Contacts CRUD ----
def test_contacts_crud(s):
    payload = {"name": "TEST_Anna Müller", "role": "Mitarbeiterin", "email": "anna@test.de"}
    r = s.post(f"{API}/contacts", json=payload)
    assert r.status_code == 200, r.text
    c = r.json()
    assert c["name"] == payload["name"]
    cid = c["id"]

    # GET verifies persistence
    r = s.get(f"{API}/contacts")
    assert r.status_code == 200
    assert any(x["id"] == cid for x in r.json())

    # update
    r = s.put(f"{API}/contacts/{cid}", json={**payload, "role": "HR"})
    assert r.status_code == 200
    assert r.json()["role"] == "HR"

    pytest.contact_id = cid


def test_contacts_delete_nonexistent(s):
    r = s.delete(f"{API}/contacts/nonexistent-id-xyz")
    assert r.status_code == 404


# ---- Tasks CRUD ----
def test_tasks_crud(s):
    payload = {
        "title": "TEST_Task 1",
        "description": "Testbeschreibung",
        "priority": "high",
        "status": "open",
    }
    r = s.post(f"{API}/tasks", json=payload)
    assert r.status_code == 200, r.text
    t = r.json()
    assert t["title"] == payload["title"]
    tid = t["id"]

    # filter list
    r = s.get(f"{API}/tasks", params={"status": "open"})
    assert r.status_code == 200
    assert any(x["id"] == tid for x in r.json())

    # patch status
    r = s.patch(f"{API}/tasks/{tid}/status", params={"status": "done"})
    assert r.status_code == 200

    # verify status persisted
    r = s.get(f"{API}/tasks", params={"status": "done"})
    assert any(x["id"] == tid for x in r.json())

    # update
    r = s.put(f"{API}/tasks/{tid}", json={**payload, "title": "TEST_Task 1b"})
    assert r.status_code == 200
    assert r.json()["title"] == "TEST_Task 1b"

    # delete
    r = s.delete(f"{API}/tasks/{tid}")
    assert r.status_code == 200


# ---- Rules CRUD + Engine ----
def test_rule_engine_flow(s):
    # Create contact
    r = s.post(f"{API}/contacts", json={"name": "TEST_Engine Contact"})
    assert r.status_code == 200
    contact_id = r.json()["id"]

    # Create rule
    rule_payload = {
        "name": "TEST_Rule arztzeugnis",
        "trigger_event": "arztzeugnis_eingegangen",
        "trigger_contact_id": contact_id,
        "actions": [
            {"type": "create_task", "params": {"title": "An HR weiterleiten", "priority": "high"}},
            {"type": "notify", "params": {"message": "Arztzeugnis erhalten"}},
        ],
        "enabled": True,
    }
    r = s.post(f"{API}/rules", json=rule_payload)
    assert r.status_code == 200, r.text
    rule = r.json()
    rid = rule["id"]
    assert rule["trigger_count"] == 0

    # Fire event matching contact
    r = s.post(f"{API}/events", json={"type": "arztzeugnis_eingegangen", "contact_id": contact_id})
    assert r.status_code == 200, r.text
    evt = r.json()
    assert rid in evt["triggered_rules"]
    assert len(evt["created_tasks"]) >= 1

    # Verify task exists
    task_id = evt["created_tasks"][0]
    r = s.get(f"{API}/tasks", params={"contact_id": contact_id})
    assert any(x["id"] == task_id for x in r.json())

    # Fire event with DIFFERENT contact - should NOT trigger
    r = s.post(f"{API}/contacts", json={"name": "TEST_Other Contact"})
    other_cid = r.json()["id"]
    r = s.post(f"{API}/events", json={"type": "arztzeugnis_eingegangen", "contact_id": other_cid})
    assert rid not in r.json()["triggered_rules"]

    # Notifications created
    r = s.get(f"{API}/notifications")
    assert r.status_code == 200
    notifs = r.json()
    assert any(n.get("rule_id") == rid for n in notifs)

    # Cleanup
    s.delete(f"{API}/rules/{rid}")
    s.delete(f"{API}/contacts/{contact_id}")
    s.delete(f"{API}/contacts/{other_cid}")


def test_rule_disabled_not_triggered(s):
    r = s.post(f"{API}/rules", json={
        "name": "TEST_Disabled",
        "trigger_event": "test_disabled_event_xyz",
        "actions": [{"type": "create_task", "params": {"title": "X"}}],
        "enabled": False,
    })
    rid = r.json()["id"]
    r = s.post(f"{API}/events", json={"type": "test_disabled_event_xyz"})
    assert rid not in r.json()["triggered_rules"]
    s.delete(f"{API}/rules/{rid}")


# ---- Documents Upload + AI ----
def test_document_upload_and_analyze(s):
    # Use a small fake PDF/text file
    files = {"file": ("TEST_arztzeugnis_anna.pdf", b"%PDF-1.4 test content", "application/pdf")}
    r = s.post(f"{API}/documents/upload", files=files)
    if r.status_code != 200:
        pytest.skip(f"Upload failed (storage maybe unavailable): {r.status_code} {r.text[:200]}")
    doc = r.json()
    did = doc["id"]
    assert doc["original_filename"] == "TEST_arztzeugnis_anna.pdf"

    # list
    r = s.get(f"{API}/documents")
    assert any(d["id"] == did for d in r.json())

    # Analyze with AI
    r = s.post(f"{API}/documents/{did}/analyze", timeout=120)
    if r.status_code != 200:
        pytest.fail(f"AI analyze failed: {r.status_code} - {r.text[:500]}")
    analysis = r.json()
    assert "event_type" in analysis
    assert "summary" in analysis
    assert "suggested_actions" in analysis
    assert isinstance(analysis["suggested_actions"], list)

    # Apply suggestions
    r = s.post(f"{API}/documents/{did}/apply-suggestions", json=None)
    assert r.status_code == 200, r.text
    res = r.json()
    assert "created_task_ids" in res

    # cleanup
    s.delete(f"{API}/documents/{did}")


# ---- Notifications ----
def test_notifications_endpoints(s):
    r = s.get(f"{API}/notifications")
    assert r.status_code == 200
    assert isinstance(r.json(), list)

    r = s.post(f"{API}/notifications/read-all")
    assert r.status_code == 200

    r = s.post(f"{API}/notifications/nonexistent-xyz/read")
    assert r.status_code == 404


# ---- Recurring Tasks (Iteration 2) ----
def test_recurring_task_spawns_on_done(s):
    """Recurring task: completing it should spawn next instance with shifted due_date."""
    from datetime import datetime, timezone, timedelta
    due = (datetime.now(timezone.utc) + timedelta(days=2)).isoformat()
    payload = {
        "title": "TEST_Recurring weekly",
        "description": "Spawn check",
        "priority": "normal",
        "status": "open",
        "due_date": due,
        "recurrence": "weekly",
    }
    r = s.post(f"{API}/tasks", json=payload)
    assert r.status_code == 200, r.text
    t = r.json()
    tid = t["id"]
    assert t["recurrence"] == "weekly"
    assert t.get("recurrence_count", 0) == 0

    # Mark done -> should spawn
    r = s.patch(f"{API}/tasks/{tid}/status", params={"status": "done"})
    assert r.status_code == 200, r.text
    body = r.json()
    spawned = body.get("spawned_task_id")
    assert spawned, f"Expected spawned_task_id, got {body}"

    # GET spawned and validate
    r = s.get(f"{API}/tasks")
    all_tasks = r.json()
    spawned_task = next((x for x in all_tasks if x["id"] == spawned), None)
    assert spawned_task is not None, "Spawned task not found in list"
    assert spawned_task["status"] == "open"
    assert spawned_task["recurrence"] == "weekly"
    assert spawned_task["recurrence_count"] == 1
    assert spawned_task["title"] == payload["title"]

    # Verify due_date was shifted +7 days (weekly)
    new_due = datetime.fromisoformat(spawned_task["due_date"].replace("Z", "+00:00"))
    orig_due = datetime.fromisoformat(due.replace("Z", "+00:00"))
    delta = (new_due - orig_due).days
    assert 6 <= delta <= 8, f"Expected ~7 day shift, got {delta}"

    # Cleanup
    s.delete(f"{API}/tasks/{tid}")
    s.delete(f"{API}/tasks/{spawned}")


def test_non_recurring_task_no_spawn(s):
    """Non-recurring task: completing must NOT spawn."""
    r = s.post(f"{API}/tasks", json={
        "title": "TEST_Non recurring",
        "priority": "normal",
        "status": "open",
        "recurrence": "none",
    })
    assert r.status_code == 200
    tid = r.json()["id"]
    r = s.patch(f"{API}/tasks/{tid}/status", params={"status": "done"})
    assert r.status_code == 200
    assert r.json().get("spawned_task_id") is None
    s.delete(f"{API}/tasks/{tid}")


def test_recurring_daily_shift(s):
    """Daily recurrence shifts due_date by 1 day."""
    from datetime import datetime, timezone, timedelta
    due = (datetime.now(timezone.utc) + timedelta(days=1)).isoformat()
    r = s.post(f"{API}/tasks", json={
        "title": "TEST_Daily",
        "priority": "normal",
        "status": "open",
        "due_date": due,
        "recurrence": "daily",
    })
    tid = r.json()["id"]
    r = s.patch(f"{API}/tasks/{tid}/status", params={"status": "done"})
    spawned = r.json().get("spawned_task_id")
    assert spawned
    all_tasks = s.get(f"{API}/tasks").json()
    st = next(x for x in all_tasks if x["id"] == spawned)
    new_due = datetime.fromisoformat(st["due_date"].replace("Z", "+00:00"))
    orig_due = datetime.fromisoformat(due.replace("Z", "+00:00"))
    assert (new_due - orig_due).days == 1
    s.delete(f"{API}/tasks/{tid}"); s.delete(f"{API}/tasks/{spawned}")


def test_recurring_monthly_shift(s):
    """Monthly recurrence shifts due_date by 30 days."""
    from datetime import datetime, timezone, timedelta
    due = (datetime.now(timezone.utc) + timedelta(days=5)).isoformat()
    r = s.post(f"{API}/tasks", json={
        "title": "TEST_Monthly",
        "priority": "normal",
        "status": "open",
        "due_date": due,
        "recurrence": "monthly",
    })
    tid = r.json()["id"]
    r = s.patch(f"{API}/tasks/{tid}/status", params={"status": "done"})
    spawned = r.json().get("spawned_task_id")
    assert spawned
    all_tasks = s.get(f"{API}/tasks").json()
    st = next(x for x in all_tasks if x["id"] == spawned)
    new_due = datetime.fromisoformat(st["due_date"].replace("Z", "+00:00"))
    orig_due = datetime.fromisoformat(due.replace("Z", "+00:00"))
    assert (new_due - orig_due).days == 30
    s.delete(f"{API}/tasks/{tid}"); s.delete(f"{API}/tasks/{spawned}")


# ---- Search (Iteration 2) ----
def test_search_returns_grouped_results(s):
    """Search across tasks, contacts, rules with a unique tag."""
    unique = f"TESTKW{int(time.time())}"
    # Seed: task with unique title, contact with unique name, rule with unique name
    t_id = s.post(f"{API}/tasks", json={"title": f"TEST_Find_{unique}", "priority": "normal"}).json()["id"]
    c_id = s.post(f"{API}/contacts", json={"name": f"TEST_Person_{unique}"}).json()["id"]
    r_id = s.post(f"{API}/rules", json={
        "name": f"TEST_Rule_{unique}", "trigger_event": "x", "actions": [], "enabled": True
    }).json()["id"]

    r = s.get(f"{API}/search", params={"q": unique})
    assert r.status_code == 200, r.text
    body = r.json()
    for key in ["tasks", "documents", "contacts", "rules"]:
        assert key in body, f"missing key {key}"
        assert isinstance(body[key], list)
    assert any(x["id"] == t_id for x in body["tasks"])
    assert any(x["id"] == c_id for x in body["contacts"])
    assert any(x["id"] == r_id for x in body["rules"])

    # Case-insensitive
    r2 = s.get(f"{API}/search", params={"q": unique.lower()})
    assert any(x["id"] == t_id for x in r2.json()["tasks"])

    # Cleanup
    s.delete(f"{API}/tasks/{t_id}")
    s.delete(f"{API}/contacts/{c_id}")
    s.delete(f"{API}/rules/{r_id}")


def test_search_empty_query_422(s):
    """Empty q must return 422."""
    r = s.get(f"{API}/search", params={"q": ""})
    assert r.status_code == 422


def test_search_no_match_empty_arrays(s):
    """Query with no matches returns empty arrays, not error."""
    r = s.get(f"{API}/search", params={"q": "ZZZ_NOMATCH_XYZ_12345"})
    assert r.status_code == 200
    b = r.json()
    assert b["tasks"] == [] and b["documents"] == [] and b["contacts"] == [] and b["rules"] == []


# ---- Dashboard ----
def test_dashboard_stats(s):
    r = s.get(f"{API}/dashboard/stats")
    assert r.status_code == 200
    j = r.json()
    for k in ["tasks", "contacts", "rules", "documents", "upcoming_tasks", "overdue_tasks", "recent_events"]:
        assert k in j
    for k in ["open", "in_progress", "done", "overdue"]:
        assert k in j["tasks"]
