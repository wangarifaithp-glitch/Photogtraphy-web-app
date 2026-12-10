import re
from datetime import date, datetime
from typing import Literal
from uuid import UUID

from pydantic import AliasChoices, BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

from app.models.enquiry import EnquiryStatus


class EnquiryCreate(BaseModel):
    model_config = ConfigDict(extra="ignore", str_strip_whitespace=True, populate_by_name=True)

    name: str = Field(min_length=1, max_length=120)
    organization: str | None = Field(default=None, max_length=180)
    email: EmailStr
    phone: str | None = Field(default=None, max_length=40)
    service_required: str | None = Field(
        default=None,
        min_length=1,
        max_length=140,
        validation_alias=AliasChoices("service_required", "session", "service"),
    )
    preferred_date: date | None = Field(
        default=None,
        validation_alias=AliasChoices("preferred_date", "date"),
    )
    location: str | None = Field(default=None, max_length=240)
    preferred_contact: str | None = Field(
        default=None,
        max_length=40,
        validation_alias=AliasChoices("preferred_contact", "preferredContact"),
    )
    subject: str | None = Field(default=None, max_length=140)
    message: str = Field(min_length=1, max_length=5000)
    additional_requirements: str | None = Field(
        default=None,
        max_length=5000,
        validation_alias=AliasChoices("additional_requirements", "additionalRequirements"),
    )

    @field_validator(
        "organization",
        "phone",
        "service_required",
        "preferred_date",
        "location",
        "preferred_contact",
        "subject",
        "additional_requirements",
        mode="before",
    )
    @classmethod
    def normalize_empty_optional_values(cls, value):
        return None if value == "" else value

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        return str(value).lower()

    @field_validator("preferred_date")
    @classmethod
    def validate_preferred_date(cls, value: date | None) -> date | None:
        if value is not None and value < date.today():
            raise ValueError("Preferred date cannot be in the past.")
        return value

    @field_validator("phone")
    @classmethod
    def validate_phone(cls, value: str | None) -> str | None:
        if value is None:
            return None
        normalized = re.sub(r"[\s().-]", "", value)
        if not re.fullmatch(r"\+?[1-9]\d{7,14}", normalized):
            raise ValueError("Enter a valid phone number, including its country code.")
        return normalized

    @model_validator(mode="after")
    def require_service_or_subject(self):
        if not self.service_required and not self.subject:
            raise ValueError("Provide the service required or an enquiry subject.")
        return self


class EnquiryRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    organization: str | None
    email: EmailStr
    phone: str | None
    service_required: str
    preferred_date: date | None
    location: str | None
    preferred_contact: str | None
    subject: str | None
    message: str
    additional_requirements: str | None
    status: EnquiryStatus
    created_at: datetime
    updated_at: datetime


class EnquiryReceipt(BaseModel):
    received: Literal[True] = True
    enquiry_id: UUID = Field(serialization_alias="enquiryId")
    reference_id: UUID = Field(serialization_alias="referenceId")
    message: str = "Your enquiry was received. This is not a confirmed booking."
    status: EnquiryStatus
    confirmation_email_sent: bool = Field(default=False, serialization_alias="confirmationEmailSent")


class EnquiryStatusUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: EnquiryStatus
    note: str | None = Field(default=None, max_length=5000)
