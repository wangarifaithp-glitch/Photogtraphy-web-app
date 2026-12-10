import enum
from datetime import date, datetime, timezone
from uuid import UUID, uuid4

from sqlalchemy import Date, DateTime, Enum, ForeignKey, Index, String, Text, Uuid, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base


class EnquiryStatus(str, enum.Enum):
    NEW = "new"
    REVIEWING = "reviewing"
    AWAITING_CLIENT_RESPONSE = "awaiting_client_response"
    QUOTATION_SENT = "quotation_sent"
    CONFIRMED = "confirmed"
    COMPLETED = "completed"
    CANCELLED = "cancelled"


class Enquiry(Base):
    __tablename__ = "enquiries"
    __table_args__ = (Index("ix_enquiries_status_created_at", "status", "created_at"),)

    id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid4)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    organization: Mapped[str | None] = mapped_column(String(180))
    email: Mapped[str] = mapped_column(String(254), nullable=False, index=True)
    phone: Mapped[str | None] = mapped_column(String(40))
    service_required: Mapped[str] = mapped_column(String(140), nullable=False)
    preferred_date: Mapped[date | None] = mapped_column(Date)
    location: Mapped[str | None] = mapped_column(String(240))
    preferred_contact: Mapped[str | None] = mapped_column(String(40))
    subject: Mapped[str | None] = mapped_column(String(140))
    message: Mapped[str] = mapped_column(Text, nullable=False)
    additional_requirements: Mapped[str | None] = mapped_column(Text)
    status: Mapped[EnquiryStatus] = mapped_column(
        Enum(
            EnquiryStatus,
            name="enquiry_status",
            values_callable=lambda enum_type: [item.value for item in enum_type],
        ),
        nullable=False,
        default=EnquiryStatus.NEW,
        server_default=EnquiryStatus.NEW.value,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        default=lambda: datetime.now(timezone.utc),
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )
    status_history: Mapped[list["EnquiryStatusHistory"]] = relationship(
        back_populates="enquiry",
        cascade="all, delete-orphan",
        passive_deletes=True,
        order_by="EnquiryStatusHistory.changed_at",
    )


class EnquiryStatusHistory(Base):
    __tablename__ = "enquiry_status_history"
    __table_args__ = (
        Index("ix_enquiry_status_history_enquiry_changed_at", "enquiry_id", "changed_at"),
    )

    id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid4)
    enquiry_id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("enquiries.id", ondelete="CASCADE"),
        nullable=False,
    )
    previous_status: Mapped[EnquiryStatus | None] = mapped_column(
        Enum(
            EnquiryStatus,
            name="enquiry_status",
            values_callable=lambda enum_type: [item.value for item in enum_type],
            create_type=False,
        ),
    )
    new_status: Mapped[EnquiryStatus] = mapped_column(
        Enum(
            EnquiryStatus,
            name="enquiry_status",
            values_callable=lambda enum_type: [item.value for item in enum_type],
            create_type=False,
        ),
        nullable=False,
    )
    changed_by_admin_id: Mapped[UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("admins.id", ondelete="SET NULL"),
    )
    note: Mapped[str | None] = mapped_column(Text)
    changed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        default=lambda: datetime.now(timezone.utc),
    )
    enquiry: Mapped[Enquiry] = relationship(back_populates="status_history")
