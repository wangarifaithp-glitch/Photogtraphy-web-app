from sqlalchemy import select
from uuid import UUID

from app.models.enquiry import Enquiry, EnquiryStatus, EnquiryStatusHistory
from tests.conftest import create_test_admin


def login(client) -> dict[str, str]:
    response = client.post(
        "/api/auth/token",
        data={"username": "admin@example.com", "password": "test-admin-password-123"},
    )
    assert response.status_code == 200
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def test_frontend_project_enquiry_is_saved_as_new_request(client, app_context):
    _application, session_factory = app_context
    response = client.post(
        "/api/enquiries",
        json={
            "type": "contact",
            "name": "A Client",
            "organization": "Example Organization",
            "email": "CLIENT@example.com",
            "phone": "+254 774 512 227",
            "session": "Corporate & Event Photography",
            "date": "",
            "time": "",
            "location": "Nairobi",
            "additionalRequirements": "Please include team portraits.",
            "preferredContact": "Email",
            "subject": "Project enquiry: Corporate & Event Photography",
            "message": "A photography project enquiry with enough detail.",
            "createdAt": "ignored-client-timestamp",
        },
    )

    assert response.status_code == 201
    assert response.json()["received"] is True
    assert response.json()["referenceId"] == response.json()["enquiryId"]
    assert response.json()["status"] == "new"
    assert response.json()["confirmationEmailSent"] is False
    with session_factory() as db:
        enquiry = db.scalar(select(Enquiry))
        history = db.scalars(select(EnquiryStatusHistory)).all()
    assert enquiry is not None
    assert enquiry.email == "client@example.com"
    assert enquiry.phone == "+254774512227"
    assert enquiry.preferred_date is None
    assert enquiry.status is EnquiryStatus.NEW
    assert len(history) == 1
    assert history[0].previous_status is None
    assert history[0].new_status is EnquiryStatus.NEW


def test_existing_contact_form_accepts_empty_service_and_uses_subject(client):
    response = client.post(
        "/api/public/inquiries",
        json={
            "type": "contact",
            "name": "A Client",
            "email": "client@example.com",
            "phone": "",
            "organization": "",
            "session": "",
            "subject": "People & portraits",
            "date": "",
            "location": "",
            "additionalRequirements": "",
            "preferredContact": "",
            "message": "Please contact me about team portraits.",
            "createdAt": "ignored-client-timestamp",
        },
    )
    assert response.status_code == 201
    assert response.json()["received"] is True


def test_legacy_frontend_endpoint_remains_available(client):
    response = client.post(
        "/api/public/inquiries",
        json={
            "type": "contact",
            "name": "A Client",
            "email": "client@example.com",
            "subject": "People & portraits",
            "message": "Please contact me about team portraits.",
        },
    )
    assert response.status_code == 201
    assert response.json()["received"] is True


def test_invalid_email_and_phone_are_rejected(client):
    response = client.post(
        "/api/public/inquiries",
        json={
            "name": "A Client",
            "email": "not-an-email",
            "phone": "123",
            "service": "Portraits",
            "message": "Please photograph our team.",
        },
    )
    assert response.status_code == 422


def test_invalid_phone_is_rejected(client):
    response = client.post(
        "/api/public/inquiries",
        json={
            "name": "A Client",
            "email": "client@example.com",
            "phone": "123",
            "service": "Portraits",
            "message": "Please photograph our team.",
        },
    )
    assert response.status_code == 422


def test_preferred_date_cannot_be_in_the_past(client):
    response = client.post(
        "/api/enquiries",
        json={
            "name": "A Client",
            "email": "client@example.com",
            "service": "Portraits",
            "preferred_date": "2020-01-01",
            "message": "Please photograph our team.",
        },
    )
    assert response.status_code == 422


def test_admin_can_filter_enquiries_and_update_status(client, app_context):
    _application, session_factory = app_context
    create_test_admin(session_factory)
    created = client.post(
        "/api/public/inquiries",
        json={
            "name": "A Client",
            "email": "client@example.com",
            "subject": "General enquiry",
            "message": "Please contact me about an upcoming project.",
        },
    )
    enquiry_id = created.json()["enquiryId"]

    listing = client.get("/api/admin/enquiries")
    assert listing.status_code == 401

    headers = login(client)
    listing = client.get("/api/admin/enquiries?status=new&limit=1&offset=0", headers=headers)
    assert listing.status_code == 200
    assert len(listing.json()) == 1
    assert listing.json()[0]["id"] == enquiry_id

    updated = client.patch(
        f"/api/admin/enquiries/{enquiry_id}",
        headers=headers,
        json={"status": "reviewing", "note": "Scope is being reviewed."},
    )
    assert updated.status_code == 200
    assert updated.json()["status"] == "reviewing"
    detail = client.get(f"/api/admin/enquiries/{enquiry_id}", headers=headers)
    assert detail.status_code == 200
    assert detail.json()["id"] == enquiry_id
    with session_factory() as db:
        history = db.scalars(
            select(EnquiryStatusHistory).where(
                EnquiryStatusHistory.enquiry_id == UUID(enquiry_id)
            )
        ).all()
    assert len(history) == 2
    assert history[1].previous_status is EnquiryStatus.NEW
    assert history[1].new_status is EnquiryStatus.REVIEWING
    assert history[1].changed_by_admin_id is not None
    assert history[1].note == "Scope is being reviewed."


def test_delete_is_admin_only_and_removes_enquiry(client, app_context):
    _application, session_factory = app_context
    create_test_admin(session_factory, email="editor@example.com", role="editor")
    editor_login = client.post(
        "/api/auth/token",
        data={"username": "editor@example.com", "password": "test-admin-password-123"},
    )
    editor_headers = {"Authorization": f"Bearer {editor_login.json()['access_token']}"}

    created = client.post(
        "/api/enquiries",
        json={
            "name": "A Client",
            "email": "client@example.com",
            "subject": "General enquiry",
            "message": "Please contact me about an upcoming project.",
        },
    )
    enquiry_id = created.json()["enquiryId"]
    assert client.get(f"/api/admin/enquiries/{enquiry_id}", headers=editor_headers).status_code == 200
    assert client.delete(
        f"/api/admin/enquiries/{enquiry_id}",
        headers=editor_headers,
    ).status_code == 403

    create_test_admin(session_factory)
    admin_headers = login(client)
    deleted = client.delete(f"/api/admin/enquiries/{enquiry_id}", headers=admin_headers)
    assert deleted.status_code == 204
    assert client.get(f"/api/admin/enquiries/{enquiry_id}", headers=admin_headers).status_code == 404
    with session_factory() as db:
        assert db.scalars(
            select(EnquiryStatusHistory).where(
                EnquiryStatusHistory.enquiry_id == UUID(enquiry_id)
            )
        ).all() == []
