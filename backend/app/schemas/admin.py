from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict

from app.models.enquiry import EnquiryStatus


class AdminRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    email: str
    role: str
    is_active: bool
    created_at: datetime


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int


class AdminOverview(BaseModel):
    total_enquiries: int
    by_status: dict[EnquiryStatus, int]
