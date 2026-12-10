from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import and_, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.security import get_current_admin
from app.database.connection import get_db
from app.models.admin import Admin
from app.models.gallery import GalleryCategory
from app.models.photograph import Photograph
from app.schemas.gallery import (
    GalleryCreate,
    GalleryDetail,
    GalleryRead,
    GallerySummary,
    GalleryUpdate,
    PhotographCreate,
    PhotographRead,
    PhotographUpdate,
)

router = APIRouter(tags=["Galleries"])


def commit_unique_record(db: Session) -> None:
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A gallery with that slug already exists.",
        ) from None


@router.get("/public/galleries", response_model=list[GallerySummary])
def list_public_galleries(db: Annotated[Session, Depends(get_db)]) -> list[GallerySummary]:
    published_photos = and_(
        Photograph.category_id == GalleryCategory.id,
        Photograph.is_published.is_(True),
    )
    rows = db.execute(
        select(GalleryCategory, func.count(Photograph.id))
        .outerjoin(Photograph, published_photos)
        .where(GalleryCategory.is_published.is_(True))
        .group_by(GalleryCategory.id)
        .order_by(GalleryCategory.display_order, GalleryCategory.name)
    ).all()
    return [
        GallerySummary(
            id=gallery.id,
            name=gallery.name,
            slug=gallery.slug,
            description=gallery.description,
            cover_url=gallery.cover_url,
            is_published=gallery.is_published,
            display_order=gallery.display_order,
            created_at=gallery.created_at,
            updated_at=gallery.updated_at,
            photo_count=photo_count,
        )
        for gallery, photo_count in rows
    ]


@router.get("/public/galleries/{slug}", response_model=GalleryDetail)
def read_public_gallery(
    slug: str,
    db: Annotated[Session, Depends(get_db)],
) -> GalleryDetail:
    gallery = db.scalar(
        select(GalleryCategory).where(
            GalleryCategory.slug == slug,
            GalleryCategory.is_published.is_(True),
        )
    )
    if gallery is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Gallery not found.")

    photographs = db.scalars(
        select(Photograph)
        .where(Photograph.category_id == gallery.id, Photograph.is_published.is_(True))
        .order_by(Photograph.sort_order, Photograph.created_at)
    ).all()
    return GalleryDetail(
        id=gallery.id,
        name=gallery.name,
        slug=gallery.slug,
        description=gallery.description,
        cover_url=gallery.cover_url,
        is_published=gallery.is_published,
        display_order=gallery.display_order,
        created_at=gallery.created_at,
        updated_at=gallery.updated_at,
        photographs=[PhotographRead.model_validate(photo) for photo in photographs],
    )


@router.get("/admin/galleries", response_model=list[GalleryRead])
def list_admin_galleries(
    db: Annotated[Session, Depends(get_db)],
    _admin: Annotated[Admin, Depends(get_current_admin)],
) -> list[GalleryCategory]:
    return list(
        db.scalars(
            select(GalleryCategory).order_by(
                GalleryCategory.display_order,
                GalleryCategory.name,
            )
        ).all()
    )


@router.post("/admin/galleries", response_model=GalleryRead, status_code=status.HTTP_201_CREATED)
def create_gallery(
    payload: GalleryCreate,
    db: Annotated[Session, Depends(get_db)],
    _admin: Annotated[Admin, Depends(get_current_admin)],
) -> GalleryCategory:
    gallery = GalleryCategory(
        name=payload.name,
        slug=payload.slug,
        description=payload.description,
        cover_url=str(payload.cover_url) if payload.cover_url else None,
        is_published=payload.is_published,
        display_order=payload.display_order,
    )
    db.add(gallery)
    commit_unique_record(db)
    db.refresh(gallery)
    return gallery


@router.patch("/admin/galleries/{gallery_id}", response_model=GalleryRead)
def update_gallery(
    gallery_id: UUID,
    payload: GalleryUpdate,
    db: Annotated[Session, Depends(get_db)],
    _admin: Annotated[Admin, Depends(get_current_admin)],
) -> GalleryCategory:
    gallery = db.get(GalleryCategory, gallery_id)
    if gallery is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Gallery not found.")

    updates = payload.model_dump(exclude_unset=True)
    if "cover_url" in updates:
        updates["cover_url"] = str(payload.cover_url) if payload.cover_url else None
    for field_name, value in updates.items():
        setattr(gallery, field_name, value)
    commit_unique_record(db)
    db.refresh(gallery)
    return gallery


@router.post(
    "/admin/galleries/{gallery_id}/photographs",
    response_model=PhotographRead,
    status_code=status.HTTP_201_CREATED,
)
def create_photograph(
    gallery_id: UUID,
    payload: PhotographCreate,
    db: Annotated[Session, Depends(get_db)],
    _admin: Annotated[Admin, Depends(get_current_admin)],
) -> Photograph:
    if db.get(GalleryCategory, gallery_id) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Gallery not found.")
    photograph = Photograph(
        category_id=gallery_id,
        title=payload.title,
        alt_text=payload.alt_text,
        image_url=str(payload.image_url),
        is_published=payload.is_published,
        sort_order=payload.sort_order,
    )
    db.add(photograph)
    db.commit()
    db.refresh(photograph)
    return photograph


@router.patch("/admin/photographs/{photograph_id}", response_model=PhotographRead)
def update_photograph(
    photograph_id: UUID,
    payload: PhotographUpdate,
    db: Annotated[Session, Depends(get_db)],
    _admin: Annotated[Admin, Depends(get_current_admin)],
) -> Photograph:
    photograph = db.get(Photograph, photograph_id)
    if photograph is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Photograph not found.")

    updates = payload.model_dump(exclude_unset=True)
    if "image_url" in updates:
        updates["image_url"] = str(payload.image_url) if payload.image_url else None
    for field_name, value in updates.items():
        setattr(photograph, field_name, value)
    db.commit()
    db.refresh(photograph)
    return photograph


@router.delete("/admin/photographs/{photograph_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_photograph(
    photograph_id: UUID,
    db: Annotated[Session, Depends(get_db)],
    _admin: Annotated[Admin, Depends(get_current_admin)],
) -> None:
    photograph = db.get(Photograph, photograph_id)
    if photograph is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Photograph not found.")
    db.delete(photograph)
    db.commit()
