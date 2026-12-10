from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.security import (
    create_access_token,
    dummy_password_hash,
    get_current_admin,
    verify_password,
)
from app.database.connection import get_db
from app.models.admin import Admin
from app.schemas.admin import AdminRead, TokenResponse

router = APIRouter(tags=["Authentication"])


@router.post("/token", response_model=TokenResponse)
def issue_access_token(
    form_data: Annotated[OAuth2PasswordRequestForm, Depends()],
    db: Annotated[Session, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> TokenResponse:
    email = form_data.username.strip().lower()
    admin = db.scalar(select(Admin).where(Admin.email == email))
    password_hash = admin.password_hash if admin is not None else dummy_password_hash
    valid_password = verify_password(form_data.password, password_hash)
    if admin is None or not valid_password or not admin.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    return TokenResponse(
        access_token=create_access_token(admin.id, settings),
        expires_in=settings.access_token_expire_minutes * 60,
    )


@router.get("/me", response_model=AdminRead)
def read_current_admin(
    admin: Annotated[Admin, Depends(get_current_admin)],
) -> Admin:
    return admin
