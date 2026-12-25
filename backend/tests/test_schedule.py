"""Catalogue management, study groups, the timetable and seats in groups."""
from __future__ import annotations

from datetime import date, timedelta

import pytest

from app.models import AuditLog, Client, Contract, ContractStatus, Course, Enrollment, GroupMember, Lesson, StudyGroup, User, UserRole
from app.services.schedule import series_dates

PASSWORDS = {"admin": "Admin-2026!", "manager": "Manager-2026!", "viewer": "Viewer-2026!"}
MONDAY = date.today() + timedelta(days=7 - date.today().weekday())  # next week, so every lesson below is ahead


def as_user(client, username="admin"):
    client.post("/api/auth/logout")
    assert client.post("/api/auth/login", json={"username": username, "password": PASSWORDS[username]}).status_code == 200


def course_id(db, code="PY-101"):
    return db.query(Course.id).filter(Course.code == code).scalar()


def make_group(client, db, name="PY-1", **extra):
    body = {"course_id": course_id(db), "name": name, "teacher": "Асель Маратова", "room": "201", "capacity": 12, **extra}
    r = client.post("/api/groups", json=body)
    assert r.status_code == 201, r.text
    return r.json()


def add_lessons(client, group_id, **extra):
    body = {"first_date": MONDAY.isoformat(), "start": "19:00", "duration_min": 90, **extra}
    return client.post(f"/api/groups/{group_id}/lessons", json=body)


def enroll(db, client_id=1, code="PY-101", contract_status=None):
    row = Enrollment(client_id=client_id, course_id=course_id(db, code), price_kzt=100)
    if contract_status:
        contract = Contract(number=f"T-{client_id}-{code}", client_id=client_id, status=contract_status, total_kzt=100)
        db.add(contract)
        db.flush()
        row.contract_id = contract.id
    db.add(row)
    db.commit()
    return row.id


# --- catalogue -----------------------------------------------------------------------------------------------------


def test_admin_creates_and_reprices_a_course_without_touching_sold_enrollments(client, db_session):
    as_user(client)
    r = client.post("/api/courses", json={"code": " go-101 ", "title": " Go ", "description": "  ", "price_kzt": "150000"})
    assert r.status_code == 201
    course = r.json()
    assert (course["code"], course["title"], course["description"], course["is_active"]) == ("GO-101", "Go", None, True)
    sold = client.post("/api/enrollments", json={"client_id": 1, "course_id": course["id"]}).json()[0]
    assert client.patch(f"/api/courses/{course['id']}", json={"price_kzt": "180000"}).json()["price_kzt"] == "180000.00"
    assert client.get("/api/clients/1/enrollments").json()[0]["price_kzt"] == sold["price_kzt"] == "150000.00"
    details = [d for (d,) in db_session.query(AuditLog.detail).filter(AuditLog.action == "course.updated")]
    assert details == ["course=GO-101 price=150000.00->180000"]


@pytest.mark.parametrize("body", [
    {"code": "PY 1", "title": "x", "price_kzt": "1"},
    {"code": "PY-9", "title": "   ", "price_kzt": "1"},
    {"code": "PY-9", "title": "x", "price_kzt": "0"},
    {"code": "PY-9", "title": "x", "price_kzt": "-5"},
    {"code": "PY-9", "title": "x", "price_kzt": "1.234"},
    {"code": "PY-9", "title": "x", "price_kzt": "99999999999"},
])
def test_a_bad_course_is_refused(client, body):
    as_user(client)
    assert client.post("/api/courses", json=body).status_code == 422


def test_course_code_is_unique_and_required_fields_cannot_be_cleared(client, db_session):
    as_user(client)
    assert client.post("/api/courses", json={"code": "py-101", "title": "x", "price_kzt": "1"}).status_code == 409
    assert client.patch(f"/api/courses/{course_id(db_session)}", json={"title": None}).status_code == 400
    assert client.patch("/api/courses/999", json={"title": "x"}).status_code == 404


def test_withdrawing_a_course_waits_for_its_packages(client, db_session):
    as_user(client)
    cid = course_id(db_session)
    package = client.get("/api/packages").json()[0]
    refused = client.patch(f"/api/courses/{cid}", json={"is_active": False})
    assert refused.status_code == 409 and "PACK-START" in refused.json()["detail"]
    assert client.patch(f"/api/packages/{package['id']}", json={"is_active": False}).status_code == 200
    assert client.patch(f"/api/courses/{cid}", json={"is_active": False}).status_code == 200
    assert cid not in [c["id"] for c in client.get("/api/courses").json()]
    assert cid in [c["id"] for c in client.get("/api/courses", params={"include_withdrawn": True}).json()]
    # the package cannot come back while one of its courses is not on sale
    assert client.patch(f"/api/packages/{package['id']}", json={"is_active": True}).status_code == 409


def test_package_contents_can_be_changed(client, db_session):
    as_user(client)
    new = client.post("/api/courses", json={"code": "GO-101", "title": "Go", "price_kzt": "1000"}).json()["id"]
    r = client.post("/api/packages", json={"code": "PACK-2", "title": "Two", "price_kzt": "900", "course_ids": [new, course_id(db_session)]})
    assert r.status_code == 201
    pid = r.json()["id"]
    r = client.patch(f"/api/packages/{pid}", json={"course_ids": [new, course_id(db_session, "DATA-110")]})
    assert sorted(r.json()["course_ids"]) == sorted([new, course_id(db_session, "DATA-110")])
    assert client.patch(f"/api/packages/{pid}", json={"course_ids": [new, new]}).status_code == 400
    assert client.patch(f"/api/packages/{pid}", json={"course_ids": [new, 999]}).status_code == 409
    assert client.patch(f"/api/packages/{pid}", json={"course_ids": [new]}).status_code == 422


# --- roles ---------------------------------------------------------------------------------------------------------


@pytest.mark.parametrize("username", ["manager", "viewer"])
def test_only_an_admin_changes_the_catalogue_and_the_timetable(client, db_session, username):
    as_user(client)
    group = make_group(client, db_session)
    lesson = add_lessons(client, group["id"]).json()[0]
    as_user(client, username)
    calls = [
        client.post("/api/courses", json={"code": "X-1", "title": "x", "price_kzt": "1"}),
        client.patch(f"/api/courses/{course_id(db_session)}", json={"price_kzt": "1"}),
        client.post("/api/packages", json={"code": "X-2", "title": "x", "price_kzt": "1", "course_ids": [1, 2]}),
        client.patch("/api/packages/1", json={"price_kzt": "1"}),
        client.post("/api/groups", json={"course_id": 1, "name": "x", "teacher": "x"}),
        client.patch(f"/api/groups/{group['id']}", json={"name": "x"}),
        add_lessons(client, group["id"]),
        client.patch(f"/api/lessons/{lesson['id']}", json={"cancelled": True}),
        client.delete(f"/api/lessons/{lesson['id']}"),
    ]
    assert [r.status_code for r in calls] == [403] * len(calls)
    assert client.get("/api/groups").status_code == 200
    assert client.get(f"/api/groups/{group['id']}").status_code == 200


def test_the_timetable_needs_a_session(client):
    for path in ("/api/groups", "/api/groups/1", "/api/schedule?from=2026-01-01&to=2026-01-07"):
        assert client.get(path).status_code == 401


def test_a_viewer_cannot_seat_students(client, db_session):
    as_user(client)
    group = make_group(client, db_session)
    eid = enroll(db_session)
    as_user(client, "viewer")
    assert client.put(f"/api/enrollments/{eid}/group", json={"group_id": group["id"]}).status_code == 403
    assert client.get(f"/api/groups/{group['id']}/candidates").status_code == 403


# --- timetable -----------------------------------------------------------------------------------------------------


def test_series_dates_walks_the_chosen_weekdays():
    assert series_dates(date(2026, 12, 25), [], 1) == [date(2026, 12, 25)]
    assert series_dates(date(2026, 12, 25), [0, 2], 3) == [date(2026, 12, 28), date(2026, 12, 30), date(2027, 1, 4)]


def test_lessons_are_kept_in_utc_and_shown_in_almaty_time(client, db_session):
    as_user(client)
    group = make_group(client, db_session)
    r = add_lessons(client, group["id"], start="02:00", weekdays=[0, 2], count=4)
    assert r.status_code == 201
    first = r.json()[0]
    assert (first["date"], first["start"], first["end"], first["duration_min"]) == (MONDAY.isoformat(), "02:00", "03:30", 90)
    assert first["starts_at"] == f"{(MONDAY - timedelta(days=1)).isoformat()}T21:00:00"
    # the early lesson belongs to Monday, although it is still Sunday in UTC
    monday = client.get("/api/schedule", params={"from": MONDAY.isoformat(), "to": MONDAY.isoformat()}).json()
    assert [x["id"] for x in monday] == [first["id"]]
    listed = client.get("/api/groups").json()[0]
    assert (listed["lessons_total"], listed["lessons_left"], listed["next_lesson_at"]) == (4, 4, first["starts_at"])


def test_a_group_a_teacher_and_a_room_cannot_be_in_two_places(client, db_session):
    as_user(client)
    one = make_group(client, db_session)
    assert add_lessons(client, one["id"]).status_code == 201
    assert "already has a lesson" in add_lessons(client, one["id"], start="20:00").json()["detail"]
    same_teacher = make_group(client, db_session, "PY-2", teacher=" асель  МАРАТОВА ", room="305")
    assert "teacher is busy" in add_lessons(client, same_teacher["id"], start="20:00").json()["detail"]
    same_room = make_group(client, db_session, "PY-3", teacher="Виктор Цой")
    assert "room is taken" in add_lessons(client, same_room["id"], start="18:00").json()["detail"]
    # back to back is fine, and so are two online groups
    assert add_lessons(client, same_room["id"], start="20:30").status_code == 201
    for name, teacher in (("ON-1", "Игорь"), ("ON-2", "Нурбол")):
        online = make_group(client, db_session, name, teacher=teacher, room="  ")
        assert online["room"] is None
        assert add_lessons(client, online["id"]).status_code == 201


def test_a_clash_adds_no_lesson_of_the_series(client, db_session):
    as_user(client)
    one = make_group(client, db_session)
    add_lessons(client, one["id"], first_date=(MONDAY + timedelta(days=7)).isoformat())
    two = make_group(client, db_session, "PY-2", teacher="Виктор Цой")
    assert add_lessons(client, two["id"], weekdays=[0], count=3).status_code == 409
    assert db_session.query(Lesson).filter(Lesson.group_id == two["id"]).count() == 0


def test_a_lesson_can_be_moved_cancelled_and_restored(client, db_session):
    as_user(client)
    one, two = make_group(client, db_session), make_group(client, db_session, "PY-2", teacher="Виктор Цой")
    lesson = add_lessons(client, one["id"]).json()[0]
    path = f"/api/lessons/{lesson['id']}"
    moved = client.patch(path, json={"date": (MONDAY + timedelta(days=1)).isoformat(), "start": "18:00"}).json()
    assert (moved["date"], moved["start"], moved["end"]) == ((MONDAY + timedelta(days=1)).isoformat(), "18:00", "19:30")
    assert client.patch(path, json={"duration_min": 60, "topic": " Циклы "}).json()["topic"] == "Циклы"
    assert client.patch(path, json={"cancelled": True}).json()["cancelled"] is True
    # the slot is free while the lesson is cancelled; restoring it checks again
    assert add_lessons(client, two["id"], first_date=(MONDAY + timedelta(days=1)).isoformat(), start="18:00").status_code == 201
    assert client.patch(path, json={"cancelled": False}).status_code == 409


def test_changing_the_teacher_checks_the_lessons_ahead(client, db_session):
    as_user(client)
    one, two = make_group(client, db_session), make_group(client, db_session, "PY-2", teacher="Виктор Цой", room="305")
    add_lessons(client, one["id"], weekdays=[0], count=2)
    add_lessons(client, two["id"], weekdays=[0], count=2)
    assert client.patch(f"/api/groups/{two['id']}", json={"teacher": "Асель Маратова"}).status_code == 409
    assert client.patch(f"/api/groups/{two['id']}", json={"room": "201"}).status_code == 409
    assert client.patch(f"/api/groups/{two['id']}", json={"room": None}).json()["room"] is None


def test_closing_a_group_frees_its_lessons_ahead(client, db_session):
    as_user(client)
    one = make_group(client, db_session)
    add_lessons(client, one["id"], weekdays=[0], count=3)
    closed = client.patch(f"/api/groups/{one['id']}", json={"is_active": False}).json()
    assert (closed["is_active"], closed["lessons_left"]) == (False, 0)
    assert client.get("/api/groups").json() == []
    assert len(client.get("/api/groups", params={"include_closed": True}).json()) == 1
    assert add_lessons(client, one["id"]).status_code == 409


def test_a_past_lesson_cannot_be_deleted(client, db_session):
    as_user(client)
    group = make_group(client, db_session)
    past = add_lessons(client, group["id"], first_date=(date.today() - timedelta(days=3)).isoformat()).json()[0]
    ahead = add_lessons(client, group["id"]).json()[0]
    assert client.delete(f"/api/lessons/{past['id']}").status_code == 409
    assert client.delete(f"/api/lessons/{ahead['id']}").status_code == 204
    assert client.delete(f"/api/lessons/{ahead['id']}").status_code == 404


@pytest.mark.parametrize("body, code", [
    ({"count": 5}, 400),
    ({"weekdays": [7]}, 422),
    ({"weekdays": [0], "count": 101}, 422),
    ({"duration_min": 5}, 422),
    ({"first_date": "9999-12-31"}, 400),
    ({"first_date": "0001-01-01"}, 400),
    ({"weekdays": [0, 1], "duration_min": 600, "start": "23:00", "count": 2}, 201),
])
def test_series_limits(client, db_session, body, code):
    as_user(client)
    assert add_lessons(client, make_group(client, db_session)["id"], **body).status_code == code


@pytest.mark.parametrize("first, last, code", [
    ("2026-01-01", "2026-03-04", 200), ("2026-01-01", "2026-03-05", 400), ("2026-01-02", "2026-01-01", 400),
    ("0001-01-01", "0001-01-02", 400), ("9999-12-31", "9999-12-31", 400), ("x", "2026-01-01", 422),
])
def test_timetable_window(client, first, last, code):
    as_user(client)
    assert client.get("/api/schedule", params={"from": first, "to": last}).status_code == code


# --- seats ---------------------------------------------------------------------------------------------------------


def test_a_manager_seats_moves_and_removes_an_own_client(client, db_session):
    as_user(client)
    one, two = make_group(client, db_session), make_group(client, db_session, "PY-2")
    eid = enroll(db_session, contract_status=ContractStatus.active)
    as_user(client, "manager")
    assert [c["enrollment_id"] for c in client.get(f"/api/groups/{one['id']}/candidates").json()] == [eid]
    path = f"/api/enrollments/{eid}/group"
    assert client.put(path, json={"group_id": one["id"]}).json()["group_name"] == "PY-1"
    assert client.get(f"/api/groups/{one['id']}/candidates").json() == []
    assert client.put(path, json={"group_id": two["id"]}).json()["group_id"] == two["id"]
    assert client.get("/api/clients/1/enrollments").json()[0]["group_name"] == "PY-2"
    assert client.get(f"/api/groups/{one['id']}").json()["members"] == []
    assert client.put(path, json={"group_id": None}).json()["group_id"] is None
    assert db_session.query(GroupMember).count() == 0
    assert db_session.query(AuditLog).filter(AuditLog.action == "group.seat_changed").count() == 3


def test_seat_rules(client, db_session):
    as_user(client)
    small = make_group(client, db_session, capacity=1)
    first, second = enroll(db_session, 1), enroll(db_session, 2)
    other_course = enroll(db_session, 1, "DATA-110")

    def seat(eid, group_id):
        return client.put(f"/api/enrollments/{eid}/group", json={"group_id": group_id})

    assert seat(first, small["id"]).status_code == 200
    assert seat(first, small["id"]).status_code == 200  # the same seat again changes nothing
    assert "full" in seat(second, small["id"]).json()["detail"]
    assert "another course" in seat(other_course, small["id"]).json()["detail"]
    assert seat(first, 999).status_code == 404
    assert seat(999, small["id"]).status_code == 404
    assert client.patch(f"/api/groups/{small['id']}", json={"capacity": 2}).status_code == 200
    assert seat(second, small["id"]).status_code == 200
    assert client.patch(f"/api/groups/{small['id']}", json={"capacity": 1}).status_code == 409


def test_a_cancelled_contract_gets_no_seat(client, db_session):
    as_user(client)
    group = make_group(client, db_session)
    eid = enroll(db_session, contract_status=ContractStatus.cancelled)
    assert client.get(f"/api/groups/{group['id']}/candidates").json() == []
    assert client.put(f"/api/enrollments/{eid}/group", json={"group_id": group["id"]}).status_code == 409


def test_a_manager_sees_only_own_clients_in_a_group(client, db_session):
    as_user(client)
    group = make_group(client, db_session)
    other = User(username="other", email="other@example.com", password_hash="x", role=UserRole.manager, is_active=True, max_discount_pct=0)
    db_session.add(other)
    db_session.flush()
    db_session.get(Client, 2).owner_id = other.id
    db_session.commit()
    mine, foreign, waiting = enroll(db_session, 1), enroll(db_session, 2), enroll(db_session, 2, "DATA-110")
    for eid in (mine, foreign):
        assert client.put(f"/api/enrollments/{eid}/group", json={"group_id": group["id"]}).status_code == 200
    data_group = make_group(client, db_session, "DATA-1", course_id=course_id(db_session, "DATA-110"), room=None)
    as_user(client, "manager")
    seen = client.get(f"/api/groups/{group['id']}")
    assert [m["client_id"] for m in seen.json()["members"]] == [1]
    assert (seen.json()["members_count"], seen.json()["hidden_members"]) == (2, 1)
    assert "Ерлан" not in seen.text
    assert client.put(f"/api/enrollments/{foreign}/group", json={"group_id": None}).status_code == 404
    assert client.get(f"/api/groups/{data_group['id']}/candidates").json() == []
    assert client.put(f"/api/enrollments/{waiting}/group", json={"group_id": data_group["id"]}).status_code == 404


# --- demo data -----------------------------------------------------------------------------------------------------


def test_the_demo_timetable_has_no_clashes_and_can_be_removed(client, db_session):
    from app.demo_data import populate, reset

    counts = populate(db_session, lambda name: f"{name.title()}-2026!", today=date(2026, 10, 17))
    assert counts["groups"] >= 6 and counts["lessons"] > 50 and counts["seats"] > 30
    lessons = db_session.query(Lesson).order_by(Lesson.starts_at).all()
    for i, a in enumerate(lessons):
        for b in lessons[i + 1:]:
            if b.starts_at >= a.ends_at:
                break
            assert a.group.teacher != b.group.teacher and (a.group.room is None or a.group.room != b.group.room)
    for group in db_session.query(StudyGroup).all():
        assert len(group.members) <= group.capacity
        assert all(m.enrollment.course_id == group.course_id for m in group.members)
    assert populate(db_session, lambda name: "x", today=date(2026, 10, 17))["groups"] == 0
    assert reset(db_session) > 0
    assert db_session.query(StudyGroup).count() == db_session.query(Lesson).count() == db_session.query(GroupMember).count() == 0
