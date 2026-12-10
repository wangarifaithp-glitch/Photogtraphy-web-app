import re
from datetime import datetime
from uuid import UUID
from urllib.parse import unquote, urlsplit

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


def validate_slug(value: str) -> str:
    if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", value):
        raise ValueError("Use lowercase letters, numbers, and single hyphens for the slug.")
    return value


def validate_image_reference(value: str | None) -> str | None:
    if value is None:
        return None

    parsed = urlsplit(value)
    if parsed.scheme in {"http", "https"} and parsed.netloc:
        return value
    if parsed.scheme == "s3" and parsed.netloc:
        path = unquote(parsed.path).lstrip("/")
    elif not parsed.scheme and not parsed.netloc and not value.startswith(("/", "\\")):
        path = unquote(parsed.path)
    else:
        raise ValueError("Use an HTTPS URL, an S3 object URI, or a relative storage path.")

    if not path or any(part in {".", ".."} for part in path.split("/")) or "\\" in path:
        raise ValueError("Storage paths must be relative and cannot traverse directories.")
    return value


class GalleryCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    name: str = Field(min_length=1, max_length=140)
    slug: str = Field(min_length=1, max_length=160)
    description: str | None = None
    cover_url: str | None = Field(
        default=None,
        description="HTTPS image URL, S3 object URI, or relative private-storage path.",
    )
    is_published: bool = False
    display_order: int = Field(default=0, ge=0)

    _validate_slug = field_validator("slug")(validate_slug)
    _validate_cover_url = field_validator("cover_url")(validate_image_reference)


class GalleryUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    name: str | None = Field(default=None, min_length=1, max_length=140)
    slug: str | None = Field(default=None, min_length=1, max_length=160)
    description: str | None = None
    cover_url: str | None = Field(
        default=None,
        description="HTTPS image URL, S3 object URI, or relative private-storage path.",
    )
    is_published: bool | None = None
    display_order: int | None = Field(default=None, ge=0)

    _validate_slug = field_validator("slug")(lambda value: None if value is None else validate_slug(value))
    _validate_cover_url = field_validator("cover_url")(validate_image_reference)

    @model_validator(mode="after")
    def reject_null_required_updates(self):
        for field_name in ("name", "slug", "is_published", "display_order"):
            if field_name in self.model_fields_set and getattr(self, field_name) is None:
                raise ValueError(f"{field_name} cannot be null.")
        return self


class GalleryRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    slug: str
    description: str | None
    cover_url: str | None
    is_published: bool
    display_order: int
    created_at: datetime
    updated_at: datetime


class PhotographCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    title: str | None = Field(default=None, max_length=200)
    alt_text: str = Field(min_length=1, max_length=500)
    image_url: str = Field(
        description="HTTPS image URL, S3 object URI, or relative private-storage path.",
    )
    is_published: bool = False
    sort_order: int = Field(default=0, ge=0)

    _validate_image_url = field_validator("image_url")(validate_image_reference)


class PhotographUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    title: str | None = Field(default=None, max_length=200)
    alt_text: str | None = Field(default=None, min_length=1, max_length=500)
    image_url: str | None = Field(
        default=None,
        description="HTTPS image URL, S3 object URI, or relative private-storage path.",
    )
    is_published: bool | None = None
    sort_order: int | None = Field(default=None, ge=0)

    _validate_image_url = field_validator("image_url")(validate_image_reference)

    @model_validator(mode="after")
    def reject_null_required_updates(self):
        for field_name in ("alt_text", "image_url", "is_published", "sort_order"):
            if field_name in self.model_fields_set and getattr(self, field_name) is None:
                raise ValueError(f"{field_name} cannot be null.")
        return self


class PhotographRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    category_id: UUID
    title: str | None
    alt_text: str
    image_url: str
    is_published: bool
    sort_order: int
    created_at: datetime
    updated_at: datetime


class GallerySummary(GalleryRead):
    photo_count: int


class GalleryDetail(GalleryRead):
    photographs: list[PhotographRead]
