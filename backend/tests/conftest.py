import os

os.environ["DATABASE_URL"] = "sqlite+pysqlite:///:memory:"
os.environ["SECRET_KEY"] = "local-test-secret-key-that-is-long-enough"

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import Settings
from app.core.security import hash_password
from app.database.base import Base
from app.database.connection import create_database_engine, create_session_factory
from app.main import create_app
from app.models.admin import Admin


@pytest.fixture
def app_context():
    settings = Settings(
        database_url="sqlite+pysqlite:///:memory:",
        secret_key="local-test-secret-key-that-is-long-enough",
        access_token_expire_minutes=15,
        cors_origins="http://localhost:3000",
        environment="test",
    )
    engine = create_database_engine(settings.database_url)
    Base.metadata.create_all(engine)
    session_factory = create_session_factory(engine)
    application = create_app(settings, session_factory=session_factory)
    yield application, session_factory
    engine.dispose()


@pytest.fixture
def client(app_context):
    application, _session_factory = app_context
    with TestClient(application) as test_client:
        yield test_client


def create_test_admin(
    session_factory: sessionmaker[Session],
    email: str = "admin@example.com",
    role: str = "admin",
) -> Admin:
    with session_factory() as db:
        admin = Admin(
            name="Test Administrator",
            email=email,
            password_hash=hash_password("test-admin-password-123"),
            role=role,
        )
        db.add(admin)
        db.commit()
        db.refresh(admin)
        return admin
