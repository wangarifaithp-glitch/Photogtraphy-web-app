import argparse
from getpass import getpass

from pydantic import EmailStr, TypeAdapter, ValidationError
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import hash_password
from app.database.connection import create_database_engine, create_session_factory
from app.models.admin import Admin
from app.services.gallery_seed import seed_gallery_categories


def create_admin() -> None:
    try:
        email = str(TypeAdapter(EmailStr).validate_python(input("Administrator email: ").strip())).lower()
    except ValidationError as error:
        raise SystemExit(f"Invalid administrator email: {error.errors()[0]['msg']}") from None

    name = input("Administrator name: ").strip()
    if not name or len(name) > 120:
        raise SystemExit("Administrator name must contain 1 to 120 characters.")
    password = getpass("Password (minimum 12 characters): ")
    confirmation = getpass("Confirm password: ")
    if password != confirmation:
        raise SystemExit("Passwords do not match.")

    try:
        password_hash = hash_password(password)
    except ValueError as error:
        raise SystemExit(str(error)) from None

    settings = get_settings()
    engine = create_database_engine(settings.database_url)
    session_factory = create_session_factory(engine)
    try:
        with session_factory() as db:
            if db.scalar(select(Admin.id).where(Admin.email == email)) is not None:
                raise SystemExit("An administrator with that email already exists.")
            db.add(Admin(name=name, email=email, password_hash=password_hash))
            try:
                db.commit()
            except IntegrityError:
                db.rollback()
                raise SystemExit("An administrator with that email already exists.") from None
    finally:
        engine.dispose()

    print(f"Administrator account created for {email}.")


def seed_categories() -> None:
    settings = get_settings()
    engine = create_database_engine(settings.database_url)
    session_factory = create_session_factory(engine)
    try:
        with session_factory() as db:
            added = seed_gallery_categories(db)
    finally:
        engine.dispose()
    print(f"Added {added} gallery categories.")


def main() -> None:
    parser = argparse.ArgumentParser(description="Manage FastAPI backend administrator accounts.")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("create-admin", help="Create an administrator account interactively.")
    commands.add_parser("seed-gallery-categories", help="Add any missing standard gallery categories.")
    arguments = parser.parse_args()
    if arguments.command == "create-admin":
        create_admin()
    elif arguments.command == "seed-gallery-categories":
        seed_categories()


if __name__ == "__main__":
    main()
