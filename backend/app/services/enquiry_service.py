import logging

from fastapi import HTTPException, status
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.models.enquiry import Enquiry, EnquiryStatus, EnquiryStatusHistory
from app.schemas.enquiry import EnquiryCreate

logger = logging.getLogger(__name__)


def create_enquiry(db: Session, payload: EnquiryCreate) -> Enquiry:
    enquiry = Enquiry(
        name=payload.name,
        organization=payload.organization,
        email=str(payload.email).lower(),
        phone=payload.phone,
        service_required=payload.service_required or payload.subject or "General enquiry",
        preferred_date=payload.preferred_date,
        location=payload.location,
        preferred_contact=payload.preferred_contact,
        subject=payload.subject,
        message=payload.message,
        additional_requirements=payload.additional_requirements,
        status=EnquiryStatus.NEW,
    )
    try:
        db.add(enquiry)
        db.flush()
        db.add(
            EnquiryStatusHistory(
                enquiry_id=enquiry.id,
                previous_status=None,
                new_status=EnquiryStatus.NEW,
            )
        )
        db.commit()
        db.refresh(enquiry)
    except SQLAlchemyError as error:
        db.rollback()
        logger.error("Could not save an enquiry (%s).", type(error).__name__)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The enquiry service is temporarily unavailable. Please try again.",
        ) from error

    logger.info("Created enquiry %s", enquiry.id)
    return enquiry
