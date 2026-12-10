import logging
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.security import require_admin_roles
from app.database.connection import get_db
from app.models.admin import Admin
from app.models.enquiry import Enquiry, EnquiryStatus, EnquiryStatusHistory
from app.schemas.enquiry import EnquiryCreate, EnquiryRead, EnquiryReceipt, EnquiryStatusUpdate
from app.services.enquiry_service import create_enquiry

router = APIRouter(tags=["Enquiries"])
logger = logging.getLogger(__name__)
staff_admin = require_admin_roles("admin", "editor")
owner_admin = require_admin_roles("admin")


@router.post(
    "/public/inquiries",
    response_model=EnquiryReceipt,
    status_code=status.HTTP_201_CREATED,
    include_in_schema=False,
)
@router.post(
    "/enquiries",
    response_model=EnquiryReceipt,
    status_code=status.HTTP_201_CREATED,
    summary="Submit a booking enquiry",
    description=(
        "Validates and stores a project enquiry. A successful response acknowledges "
        "receipt only; it does not confirm availability or a booking."
    ),
)
def submit_public_enquiry(
    payload: EnquiryCreate,
    db: Annotated[Session, Depends(get_db)],
) -> EnquiryReceipt:
    enquiry = create_enquiry(db, payload)
    return EnquiryReceipt(
        enquiry_id=enquiry.id,
        reference_id=enquiry.id,
        status=enquiry.status,
        confirmation_email_sent=False,
    )


@router.get(
    "/admin/enquiries",
    response_model=list[EnquiryRead],
    summary="List enquiries",
    description="Lists private enquiry records for authorized administrators and editors.",
)
def list_enquiries(
    db: Annotated[Session, Depends(get_db)],
    _admin: Annotated[Admin, Depends(staff_admin)],
    enquiry_status: EnquiryStatus | None = Query(default=None, alias="status"),
    service_required: str | None = Query(default=None, min_length=1, max_length=140),
    email: str | None = Query(default=None, min_length=3, max_length=254),
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=200),
) -> list[Enquiry]:
    query = select(Enquiry).order_by(Enquiry.created_at.desc()).offset(offset).limit(limit)
    if enquiry_status is not None:
        query = query.where(Enquiry.status == enquiry_status)
    if service_required is not None:
        query = query.where(Enquiry.service_required == service_required.strip())
    if email is not None:
        query = query.where(Enquiry.email == email.strip().lower())
    return list(db.scalars(query).all())


@router.get(
    "/admin/enquiries/{enquiry_id}",
    response_model=EnquiryRead,
    summary="Get enquiry details",
    description="Returns a single private enquiry to an authorized administrator or editor.",
)
def get_enquiry(
    enquiry_id: UUID,
    db: Annotated[Session, Depends(get_db)],
    _admin: Annotated[Admin, Depends(staff_admin)],
) -> Enquiry:
    enquiry = db.get(Enquiry, enquiry_id)
    if enquiry is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Enquiry not found.")
    return enquiry


@router.patch(
    "/admin/enquiries/{enquiry_id}/status",
    response_model=EnquiryRead,
    include_in_schema=False,
)
@router.patch(
    "/admin/enquiries/{enquiry_id}",
    response_model=EnquiryRead,
    summary="Update an enquiry",
    description="Updates an enquiry status and records an audit-history entry.",
)
def update_enquiry(
    enquiry_id: UUID,
    payload: EnquiryStatusUpdate,
    db: Annotated[Session, Depends(get_db)],
    _admin: Annotated[Admin, Depends(staff_admin)],
) -> Enquiry:
    enquiry = db.get(Enquiry, enquiry_id)
    if enquiry is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Enquiry not found.")

    if enquiry.status != payload.status:
        db.add(
            EnquiryStatusHistory(
                enquiry_id=enquiry.id,
                previous_status=enquiry.status,
                new_status=payload.status,
                changed_by_admin_id=_admin.id,
                note=payload.note,
            )
        )
        enquiry.status = payload.status
    elif payload.note:
        db.add(
            EnquiryStatusHistory(
                enquiry_id=enquiry.id,
                previous_status=enquiry.status,
                new_status=enquiry.status,
                changed_by_admin_id=_admin.id,
                note=payload.note,
            )
        )
    try:
        db.commit()
        db.refresh(enquiry)
    except SQLAlchemyError as error:
        db.rollback()
        logger.error("Could not update enquiry %s (%s).", enquiry_id, type(error).__name__)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The enquiry service is temporarily unavailable. Please try again.",
        ) from error
    logger.info("Updated enquiry %s to status %s.", enquiry_id, payload.status.value)
    return enquiry


@router.delete(
    "/admin/enquiries/{enquiry_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete an enquiry",
    description="Permanently deletes an enquiry and its status history. Admin role required.",
)
def delete_enquiry(
    enquiry_id: UUID,
    db: Annotated[Session, Depends(get_db)],
    _admin: Annotated[Admin, Depends(owner_admin)],
) -> Response:
    enquiry = db.get(Enquiry, enquiry_id)
    if enquiry is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Enquiry not found.")

    try:
        db.delete(enquiry)
        db.commit()
    except SQLAlchemyError as error:
        db.rollback()
        logger.error("Could not delete enquiry %s (%s).", enquiry_id, type(error).__name__)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The enquiry could not be deleted. Please try again.",
        ) from error

    logger.info("Deleted enquiry %s.", enquiry_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
