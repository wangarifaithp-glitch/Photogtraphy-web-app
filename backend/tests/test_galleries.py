from sqlalchemy import select

from app.models.gallery import GalleryCategory
from app.services.gallery_seed import seed_gallery_categories
from tests.conftest import create_test_admin


def test_seed_adds_the_five_categories_once(app_context):
    _application, session_factory = app_context
    with session_factory() as db:
        assert seed_gallery_categories(db) == 5
        assert seed_gallery_categories(db) == 0
        categories = db.scalars(
            select(GalleryCategory).order_by(GalleryCategory.display_order)
        ).all()

    assert [category.name for category in categories] == [
        "Weddings",
        "Birthday Shoots",
        "Corporate Photography",
        "Graduation",
        "Personal Photography",
    ]


def test_admin_gallery_management_publishes_only_approved_photographs(client, app_context):
    _application, session_factory = app_context
    create_test_admin(session_factory)
    token_response = client.post(
        "/api/auth/token",
        data={"username": "admin@example.com", "password": "test-admin-password-123"},
    )
    headers = {"Authorization": f"Bearer {token_response.json()['access_token']}"}

    gallery_response = client.post(
        "/api/admin/galleries",
        headers=headers,
        json={
            "name": "Weddings",
            "slug": "weddings",
            "description": "Approved wedding photographs.",
            "is_published": True,
        },
    )
    assert gallery_response.status_code == 201
    gallery_id = gallery_response.json()["id"]

    photo_response = client.post(
        f"/api/admin/galleries/{gallery_id}/photographs",
        headers=headers,
        json={
            "title": "Ceremony",
            "alt_text": "The couple exchanging vows during the ceremony.",
            "image_url": "https://images.example.com/wedding-01.jpg",
            "is_published": True,
        },
    )
    assert photo_response.status_code == 201

    public_list = client.get("/api/public/galleries")
    assert public_list.status_code == 200
    assert public_list.json()[0]["photo_count"] == 1

    detail = client.get("/api/public/galleries/weddings")
    assert detail.status_code == 200
    assert detail.json()["photographs"][0]["alt_text"] == "The couple exchanging vows during the ceremony."


def test_gallery_management_requires_admin_authentication(client):
    response = client.post(
        "/api/admin/galleries",
        json={"name": "Private", "slug": "private"},
    )
    assert response.status_code == 401


def test_gallery_image_references_accept_storage_paths_but_reject_unsafe_schemes(client, app_context):
    _application, session_factory = app_context
    create_test_admin(session_factory)
    token_response = client.post(
        "/api/auth/token",
        data={"username": "admin@example.com", "password": "test-admin-password-123"},
    )
    headers = {"Authorization": f"Bearer {token_response.json()['access_token']}"}
    gallery = client.post(
        "/api/admin/galleries",
        headers=headers,
        json={"name": "Weddings", "slug": "weddings"},
    )
    response = client.post(
        f"/api/admin/galleries/{gallery.json()['id']}/photographs",
        headers=headers,
        json={
            "alt_text": "A couple at their wedding.",
            "image_url": "private/weddings/wedding-01.jpg",
        },
    )
    assert response.status_code == 201
    assert response.json()["image_url"] == "private/weddings/wedding-01.jpg"

    unsafe = client.post(
        f"/api/admin/galleries/{gallery.json()['id']}/photographs",
        headers=headers,
        json={
            "alt_text": "Unsafe link.",
            "image_url": "javascript:alert(1)",
        },
    )
    assert unsafe.status_code == 422
