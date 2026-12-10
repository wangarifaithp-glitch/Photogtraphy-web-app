from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.gallery import GalleryCategory

GALLERY_CATEGORIES = (
    ("Weddings", "weddings", "Wedding photography.", 1),
    ("Birthday Shoots", "birthdays", "Birthday and celebration photography.", 2),
    ("Corporate Photography", "corporate", "Corporate and event photography.", 3),
    ("Graduation", "graduation", "Graduation photography.", 4),
    ("Personal Photography", "personal", "Personal portrait photography.", 5),
)


def seed_gallery_categories(db: Session) -> int:
    existing_slugs = set(db.scalars(select(GalleryCategory.slug)).all())
    added = 0
    for name, slug, description, display_order in GALLERY_CATEGORIES:
        if slug in existing_slugs:
            continue
        db.add(
            GalleryCategory(
                name=name,
                slug=slug,
                description=description,
                display_order=display_order,
                is_published=False,
            )
        )
        added += 1
    db.commit()
    return added
