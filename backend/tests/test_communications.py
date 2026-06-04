"""Tests for Klarheit Iteration 3: Communications module."""
import os
from datetime import datetime, timedelta, timezone
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "https://action-flow-manager.preview.emergentagent.com").rstrip("/")
API = f"{BASE_URL}/api"


@pytest.fixture(scope="module")
def s():
    return requests.Session()


@pytest.fixture(scope="module")
def contact(s):
    r = s.post(f"{API}/contacts", json={"name": "TEST_Comm Contact", "email": "comm@test.de"})
    assert r.status_code == 200
    yield r.json()
    s.delete(f"{API}/contacts/{r.json()['id']}")


# ---- Create with follow-up creates linked task ----
def test_create_comm_with_followup_creates_task(s, contact):
    follow_up = (datetime.now(timezone.utc) + timedelta(days=3)).isoformat()
    payload = {
        "channel": "email",
        "direction": "outgoing",
        "contact_id": contact["id"],
        "subject": "TEST_Angebot V2",
        "notes": "TEST_Bitte um Rückmeldung",
        "status": "awaiting_response",
        "follow_up_date": follow_up,
    }
    r = s.post(f"{API}/communications", json=payload)
    assert r.status_code == 200, r.text
    c = r.json()
    assert c["follow_up_task_id"], "Expected follow_up_task_id to be set"
    assert c["responded_at"] is None
    assert c["channel"] == "email"

    # verify task exists and matches
    tr = s.get(f"{API}/tasks")
    tasks = tr.json()
    task = next((t for t in tasks if t["id"] == c["follow_up_task_id"]), None)
    assert task is not None
    assert task["title"] == "Nachfassen: E-Mail — TEST_Angebot V2"
    assert "nachfassen" in task["tags"]
    assert "email" in task["tags"]
    assert task["source"] == "communication"
    assert task["source_ref"] == c["id"]
    assert task["due_date"] == follow_up
    assert task["status"] == "open"

    pytest.comm_with_followup = c


# ---- Create info / no follow up does not create task ----
def test_create_comm_info_no_task(s, contact):
    payload = {
        "channel": "call",
        "direction": "incoming",
        "contact_id": contact["id"],
        "subject": "TEST_Kurze Info",
        "status": "info",
    }
    r = s.post(f"{API}/communications", json=payload)
    assert r.status_code == 200, r.text
    c = r.json()
    assert c["follow_up_task_id"] is None
    pytest.comm_info = c


def test_create_awaiting_without_followup_no_task(s, contact):
    payload = {
        "channel": "sms",
        "direction": "outgoing",
        "subject": "TEST_SMS sans deadline",
        "status": "awaiting_response",
    }
    r = s.post(f"{API}/communications", json=payload)
    assert r.status_code == 200, r.text
    assert r.json()["follow_up_task_id"] is None
    pytest.comm_awaiting_nofu = r.json()


# ---- Respond closes linked task ----
def test_respond_marks_task_done(s):
    c = pytest.comm_with_followup
    r = s.post(f"{API}/communications/{c['id']}/respond")
    assert r.status_code == 200

    # verify communication updated
    docs = s.get(f"{API}/communications").json()
    updated = next(x for x in docs if x["id"] == c["id"])
    assert updated["status"] == "responded"
    assert updated["responded_at"]

    # verify task is now done
    tasks = s.get(f"{API}/tasks").json()
    task = next((t for t in tasks if t["id"] == c["follow_up_task_id"]), None)
    assert task and task["status"] == "done"


# ---- PUT preserves responded_at and follow_up_task_id ----
def test_update_comm_preserves_immutables(s):
    c = pytest.comm_with_followup
    payload = {
        "channel": "email",
        "direction": "outgoing",
        "contact_id": c.get("contact_id"),
        "subject": "TEST_Angebot V2 - edited",
        "notes": "edited notes",
        "status": "responded",
    }
    r = s.put(f"{API}/communications/{c['id']}", json=payload)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["subject"] == "TEST_Angebot V2 - edited"
    assert body["responded_at"] is not None  # preserved
    assert body["follow_up_task_id"] == c["follow_up_task_id"]


# ---- Filters ----
def test_list_with_filters(s, contact):
    r = s.get(f"{API}/communications", params={"contact_id": contact["id"]})
    assert r.status_code == 200
    for x in r.json():
        assert x["contact_id"] == contact["id"]

    r = s.get(f"{API}/communications", params={"channel": "call"})
    assert r.status_code == 200
    for x in r.json():
        assert x["channel"] == "call"

    r = s.get(f"{API}/communications", params={"status": "info"})
    assert r.status_code == 200
    for x in r.json():
        assert x["status"] == "info"


def test_list_sorted_desc(s):
    r = s.get(f"{API}/communications")
    assert r.status_code == 200
    items = r.json()
    if len(items) >= 2:
        ts = [x.get("occurred_at") or "" for x in items if x.get("occurred_at")]
        assert ts == sorted(ts, reverse=True)


# ---- All channels accepted ----
@pytest.mark.parametrize("channel", ["email", "call", "sms", "whatsapp", "meeting", "letter"])
def test_all_channels(s, channel):
    payload = {
        "channel": channel,
        "direction": "outgoing",
        "subject": f"TEST_{channel}",
        "status": "info",
    }
    r = s.post(f"{API}/communications", json=payload)
    assert r.status_code == 200, r.text
    assert r.json()["channel"] == channel
    s.delete(f"{API}/communications/{r.json()['id']}")


# ---- Dashboard stats ----
def test_dashboard_awaiting_count(s):
    # create a fresh awaiting
    fu = (datetime.now(timezone.utc) + timedelta(days=5)).isoformat()
    r = s.post(f"{API}/communications", json={
        "channel": "whatsapp", "direction": "outgoing",
        "subject": "TEST_dashstat", "status": "awaiting_response", "follow_up_date": fu,
    })
    assert r.status_code == 200
    cid = r.json()["id"]

    r = s.get(f"{API}/dashboard/stats")
    assert r.status_code == 200
    j = r.json()
    assert "awaiting_responses" in j
    assert j["awaiting_responses"] >= 1

    s.delete(f"{API}/communications/{cid}")


# ---- Search ----
def test_search_includes_communications(s):
    # ensure at least one exists
    r = s.post(f"{API}/communications", json={
        "channel": "letter", "direction": "incoming",
        "subject": "TEST_searchSubjectXYZ", "status": "info",
    })
    cid = r.json()["id"]

    r = s.get(f"{API}/search", params={"q": "searchSubjectXYZ"})
    assert r.status_code == 200
    j = r.json()
    assert "communications" in j
    assert any(c["id"] == cid for c in j["communications"])

    s.delete(f"{API}/communications/{cid}")


# ---- Delete cascades open follow-up task ----
def test_delete_comm_removes_followup_task(s):
    fu = (datetime.now(timezone.utc) + timedelta(days=2)).isoformat()
    r = s.post(f"{API}/communications", json={
        "channel": "email", "direction": "outgoing",
        "subject": "TEST_delete_cascade",
        "status": "awaiting_response", "follow_up_date": fu,
    })
    c = r.json()
    task_id = c["follow_up_task_id"]
    assert task_id

    r = s.delete(f"{API}/communications/{c['id']}")
    assert r.status_code == 200

    tasks = s.get(f"{API}/tasks").json()
    assert not any(t["id"] == task_id for t in tasks), "follow-up task should be deleted"


def test_delete_idempotent_when_task_done(s):
    """Delete should work even after task was already closed via respond."""
    fu = (datetime.now(timezone.utc) + timedelta(days=2)).isoformat()
    r = s.post(f"{API}/communications", json={
        "channel": "email", "direction": "outgoing",
        "subject": "TEST_delete_after_respond",
        "status": "awaiting_response", "follow_up_date": fu,
    })
    c = r.json()
    s.post(f"{API}/communications/{c['id']}/respond")
    r = s.delete(f"{API}/communications/{c['id']}")
    assert r.status_code == 200


# ---- 404 cases ----
def test_respond_404(s):
    r = s.post(f"{API}/communications/nope-xyz/respond")
    assert r.status_code == 404


def test_update_404(s):
    r = s.put(f"{API}/communications/nope-xyz", json={
        "channel": "email", "direction": "outgoing", "status": "info"
    })
    assert r.status_code == 404


def test_delete_404(s):
    r = s.delete(f"{API}/communications/nope-xyz")
    assert r.status_code == 404


# ---- Cleanup ----
def test_cleanup(s):
    # delete remaining TEST_ comms
    items = s.get(f"{API}/communications").json()
    for it in items:
        if (it.get("subject") or "").startswith("TEST_"):
            s.delete(f"{API}/communications/{it['id']}")
