from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.security import get_current_admin
from app.database.connection import get_db
from app.models.admin import Admin
from app.models.enquiry import Enquiry
from app.schemas.admin import AdminOverview

router = APIRouter(tags=["Administration"])


@router.get("/admin/overview", response_model=AdminOverview)
def read_admin_overview(
    db: Annotated[Session, Depends(get_db)],
    _admin: Annotated[Admin, Depends(get_current_admin)],
) -> AdminOverview:
    counts = db.execute(
        select(Enquiry.status, func.count(Enquiry.id)).group_by(Enquiry.status)
    ).all()
    by_status = {enquiry_status: count for enquiry_status, count in counts}
    return AdminOverview(
        total_enquiries=sum(by_status.values()),
        by_status=by_status,
    )
