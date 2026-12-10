"""Create enquiry, administration, and portfolio tables.

Revision ID: 0001_initial
Revises:
Create Date: 2026-12-10
"""
from typing import Sequence

from alembic import op
import sqlalchemy as sa

revision: str = "0001_initial"
down_revision: str | None = None
branch_labels: Sequence[str] | None = None
depends_on: Sequence[str] | None = None

enquiry_status = sa.Enum(
    "new",
    "reviewing",
    "awaiting_client_response",
    "quotation_sent",
    "confirmed",
    "completed",
    "cancelled",
    name="enquiry_status",
)


def upgrade() -> None:
    op.create_table(
        "admins",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("email", sa.String(length=254), nullable=False),
        sa.Column("password_hash", sa.String(length=512), nullable=False),
        sa.Column("role", sa.String(length=32), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("email"),
    )
    op.create_index("ix_admins_email", "admins", ["email"], unique=True)

    op.create_table(
        "enquiries",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("organization", sa.String(length=180), nullable=True),
        sa.Column("email", sa.String(length=254), nullable=False),
        sa.Column("phone", sa.String(length=40), nullable=True),
        sa.Column("service_required", sa.String(length=140), nullable=False),
        sa.Column("preferred_date", sa.Date(), nullable=True),
        sa.Column("location", sa.String(length=240), nullable=True),
        sa.Column("preferred_contact", sa.String(length=40), nullable=True),
        sa.Column("subject", sa.String(length=140), nullable=True),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column("additional_requirements", sa.Text(), nullable=True),
        sa.Column("status", enquiry_status, server_default="new", nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_enquiries_email", "enquiries", ["email"], unique=False)
    op.create_index(
        "ix_enquiries_status_created_at",
        "enquiries",
        ["status", "created_at"],
        unique=False,
    )

    op.create_table(
        "gallery_categories",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(length=140), nullable=False),
        sa.Column("slug", sa.String(length=160), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("cover_url", sa.String(length=2048), nullable=True),
        sa.Column("is_published", sa.Boolean(), nullable=False),
        sa.Column("display_order", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("slug"),
    )
    op.create_index("ix_gallery_categories_slug", "gallery_categories", ["slug"], unique=True)
    op.create_index("ix_gallery_categories_is_published", "gallery_categories", ["is_published"], unique=False)

    op.create_table(
        "photographs",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("category_id", sa.Uuid(), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=True),
        sa.Column("alt_text", sa.String(length=500), nullable=False),
        sa.Column("image_url", sa.String(length=2048), nullable=False),
        sa.Column("is_published", sa.Boolean(), nullable=False),
        sa.Column("sort_order", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["category_id"], ["gallery_categories.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_photographs_category_published_order",
        "photographs",
        ["category_id", "is_published", "sort_order"],
        unique=False,
    )

    op.create_table(
        "enquiry_status_history",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("enquiry_id", sa.Uuid(), nullable=False),
        sa.Column("previous_status", enquiry_status, nullable=True),
        sa.Column("new_status", enquiry_status, nullable=False),
        sa.Column("changed_by_admin_id", sa.Uuid(), nullable=True),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column("changed_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["enquiry_id"], ["enquiries.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["changed_by_admin_id"], ["admins.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_enquiry_status_history_enquiry_changed_at",
        "enquiry_status_history",
        ["enquiry_id", "changed_at"],
        unique=False,
    )

    gallery_categories = sa.table(
        "gallery_categories",
        sa.column("id", sa.Uuid()),
        sa.column("name", sa.String(length=140)),
        sa.column("slug", sa.String(length=160)),
        sa.column("description", sa.Text()),
        sa.column("cover_url", sa.String(length=2048)),
        sa.column("is_published", sa.Boolean()),
        sa.column("display_order", sa.Integer()),
    )
    from uuid import UUID

    op.bulk_insert(
        gallery_categories,
        [
            {
                "id": UUID("d6462e6e-3c33-4cd7-8f21-665f5a061001"),
                "name": "Weddings",
                "slug": "weddings",
                "description": "Wedding photography.",
                "cover_url": None,
                "is_published": False,
                "display_order": 1,
            },
            {
                "id": UUID("d6462e6e-3c33-4cd7-8f21-665f5a061002"),
                "name": "Birthday Shoots",
                "slug": "birthdays",
                "description": "Birthday and celebration photography.",
                "cover_url": None,
                "is_published": False,
                "display_order": 2,
            },
            {
                "id": UUID("d6462e6e-3c33-4cd7-8f21-665f5a061003"),
                "name": "Corporate Photography",
                "slug": "corporate",
                "description": "Corporate and event photography.",
                "cover_url": None,
                "is_published": False,
                "display_order": 3,
            },
            {
                "id": UUID("d6462e6e-3c33-4cd7-8f21-665f5a061004"),
                "name": "Graduation",
                "slug": "graduation",
                "description": "Graduation photography.",
                "cover_url": None,
                "is_published": False,
                "display_order": 4,
            },
            {
                "id": UUID("d6462e6e-3c33-4cd7-8f21-665f5a061005"),
                "name": "Personal Photography",
                "slug": "personal",
                "description": "Personal portrait photography.",
                "cover_url": None,
                "is_published": False,
                "display_order": 5,
            },
        ],
    )


def downgrade() -> None:
    op.drop_index(
        "ix_enquiry_status_history_enquiry_changed_at",
        table_name="enquiry_status_history",
    )
    op.drop_table("enquiry_status_history")
    op.drop_index("ix_photographs_category_published_order", table_name="photographs")
    op.drop_table("photographs")
    op.drop_index("ix_gallery_categories_is_published", table_name="gallery_categories")
    op.drop_index("ix_gallery_categories_slug", table_name="gallery_categories")
    op.drop_table("gallery_categories")
    op.drop_index("ix_enquiries_status_created_at", table_name="enquiries")
    op.drop_index("ix_enquiries_email", table_name="enquiries")
    op.drop_table("enquiries")
    op.drop_index("ix_admins_email", table_name="admins")
    op.drop_table("admins")
    enquiry_status.drop(op.get_bind(), checkfirst=True)
