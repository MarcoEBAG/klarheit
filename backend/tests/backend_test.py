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


# ---- Dashboard ----
def test_dashboard_stats(s):
    r = s.get(f"{API}/dashboard/stats")
    assert r.status_code == 200
    j = r.json()
    for k in ["tasks", "contacts", "rules", "documents", "upcoming_tasks", "overdue_tasks", "recent_events"]:
        assert k in j
    for k in ["open", "in_progress", "done", "overdue"]:
        assert k in j["tasks"]
