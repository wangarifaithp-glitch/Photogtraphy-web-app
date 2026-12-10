from tests.conftest import create_test_admin


def test_admin_login_returns_bearer_token_and_protected_profile(client, app_context):
    _application, session_factory = app_context
    create_test_admin(session_factory)

    login_response = client.post(
        "/api/auth/token",
        data={"username": "admin@example.com", "password": "test-admin-password-123"},
    )
    assert login_response.status_code == 200
    token = login_response.json()["access_token"]

    profile = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert profile.status_code == 200
    assert profile.json()["name"] == "Test Administrator"
    assert profile.json()["email"] == "admin@example.com"
    assert "password_hash" not in profile.json()


def test_admin_login_rejects_wrong_password(client, app_context):
    _application, session_factory = app_context
    create_test_admin(session_factory)

    response = client.post(
        "/api/auth/token",
        data={"username": "admin@example.com", "password": "incorrect-password"},
    )
    assert response.status_code == 401
