"""SQLAlchemy models. They mirror docs/SCHEMA.md, which is the source of truth.

The tables themselves are created by the Alembic migration, not by these
classes. If you change a table: change SCHEMA.md, add a migration, then
update the class here.
"""

import uuid
from datetime import date, datetime
from decimal import Decimal

from geoalchemy2 import Geography, Geometry
from sqlalchemy import (
    ARRAY,
    BigInteger,
    Boolean,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    Numeric,
    SmallInteger,
    Text,
    UniqueConstraint,
    cast,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, column_property, mapped_column, relationship

from app.db import Base

# Provider statuses (see "providers.status" in docs/SCHEMA.md):
#   unverified - listed publicly, no proof submitted or proof not accepted
#   pending    - listed publicly as not verified; proof waits for the founder
#   verified   - listed publicly with the badge
#   rejected   - hidden everywhere public
# The public may see every status in this tuple; only 'rejected' is left out.
PUBLIC_STATUSES = ("verified", "unverified", "pending")


class Category(Base):
    __tablename__ = "categories"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    slug: Mapped[str] = mapped_column(Text, unique=True)
    name_en: Mapped[str] = mapped_column(Text)
    name_ar: Mapped[str] = mapped_column(Text)
    icon: Mapped[str] = mapped_column(Text)
    parent_id: Mapped[int | None] = mapped_column(ForeignKey("categories.id"))
    sort_order: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    # Extra search words (migration 0016): Lebanese Arabic spellings, Arabizi,
    # English synonyms. Used by the text search and the app's category filter.
    aliases: Mapped[list[str]] = mapped_column(ARRAY(Text), server_default=text("'{}'"))


class Provider(Base):
    __tablename__ = "providers"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    # None = a listing nobody has claimed (published from a suggestion).
    owner_user_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), unique=True)
    slug: Mapped[str] = mapped_column(Text, unique=True)
    name: Mapped[str] = mapped_column(Text)
    category_id: Mapped[int] = mapped_column(ForeignKey("categories.id"))
    description: Mapped[str] = mapped_column(Text, server_default=text("''"))
    price_text: Mapped[str | None] = mapped_column(Text)
    # None only for listings imported from OpenStreetMap without a number
    # (the database refuses NULL for every other source).
    phone: Mapped[str | None] = mapped_column(Text)
    whatsapp: Mapped[str | None] = mapped_column(Text)

    # GEOGRAPHY (not GEOMETRY) so PostGIS measures in real metres on the
    # Earth's surface. With GEOMETRY, distances would be in degrees.
    # spatial_index=False because the migration creates the GIST index itself.
    location = mapped_column(
        Geography(geometry_type="POINT", srid=4326, spatial_index=False), nullable=False
    )
    area_name: Mapped[str] = mapped_column(Text)
    photos: Mapped[list[str]] = mapped_column(ARRAY(Text), server_default=text("'{}'"))
    verification_doc_url: Mapped[str | None] = mapped_column(Text)
    status: Mapped[str] = mapped_column(Text, server_default=text("'unverified'"))
    founding_member: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    featured_until: Mapped[date | None] = mapped_column(Date)
    avg_rating: Mapped[Decimal] = mapped_column(Numeric(3, 2), server_default=text("0"))
    review_count: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
    # The owner's choice: show "contacts this month" on the public profile.
    show_contact_count: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    # JSON like {"mon": [["09:00", "13:00"]], ...}; None = hours not provided.
    # The shape is described in docs/SCHEMA.md and validated in schemas.py.
    opening_hours: Mapped[dict | None] = mapped_column(JSONB)
    # Who created the listing: 'owner' (the provider, in the app),
    # 'suggestion' (the admin published it from a suggestion) or 'osm'
    # (imported from OpenStreetMap by scripts/import_osm.py).
    source: Mapped[str] = mapped_column(Text, server_default=text("'owner'"))
    # The OpenStreetMap id, e.g. 'node/123'. Only set for source 'osm'; lets
    # the import update a listing instead of adding it twice.
    osm_ref: Mapped[str | None] = mapped_column(Text, unique=True)
    # One-sentence pitch written by the owner. The public only receives it
    # while the provider is sponsored (verified + featured_until not passed).
    sponsor_hook: Mapped[str | None] = mapped_column(Text)
    # Structured price, so search can filter and sort by it. Amount and unit
    # are set together or both None; price_text stays the description.
    price_amount: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    price_unit: Mapped[str | None] = mapped_column(Text)  # hour, visit, job, item, month
    price_currency: Mapped[str] = mapped_column(Text, server_default=text("'USD'"))
    # "Available now" runs until this moment; None = switched off. Nothing
    # clears it when the time passes: every read compares it with now.
    available_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # The owner's optional price description, up to 140 characters (migration
    # 0021, docs/FAIR_PRICE.md 3.6). Their own words; shown under their prices.
    price_note: Mapped[str | None] = mapped_column(Text)

    # Not real columns: whenever a provider is loaded, the database also
    # computes latitude and longitude from `location`, so Python code can
    # simply read provider.lat and provider.lng.
    lat: Mapped[float] = column_property(func.ST_Y(cast(location, Geometry)))
    lng: Mapped[float] = column_property(func.ST_X(cast(location, Geometry)))

    # Loaded together with the provider in the same query (a JOIN), because
    # every response that shows a provider also shows its category.
    category: Mapped[Category] = relationship(lazy="joined", innerjoin=True)


class Review(Base):
    __tablename__ = "reviews"
    __table_args__ = (UniqueConstraint("provider_id", "user_id"),)

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    provider_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("providers.id", ondelete="CASCADE"))
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    author_name: Mapped[str] = mapped_column(Text)
    rating: Mapped[int] = mapped_column(SmallInteger)
    comment: Mapped[str] = mapped_column(Text, server_default=text("''"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class ContactEvent(Base):
    __tablename__ = "contact_events"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    provider_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("providers.id", ondelete="CASCADE"))
    type: Mapped[str] = mapped_column(Text)  # 'view', 'whatsapp' or 'call'
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    # True only for a signed-in user's first WhatsApp/call tap on this
    # provider that day: the public "contacts this month" counts these only.
    counts_publicly: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))


class ProviderSuggestion(Base):
    """Someone telling us about a provider who is not on Haddak yet.

    Anonymous on purpose: there is no user id and no IP address here.
    """

    __tablename__ = "provider_suggestions"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    name: Mapped[str] = mapped_column(Text)
    phone: Mapped[str | None] = mapped_column(Text)
    category_id: Mapped[int | None] = mapped_column(
        ForeignKey("categories.id", ondelete="SET NULL")
    )
    area_name: Mapped[str | None] = mapped_column(Text)
    note: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    # Optional position: both set or both None (the database checks this too).
    lat: Mapped[float | None] = mapped_column(Float)
    lng: Mapped[float | None] = mapped_column(Float)

    # The category is optional here, so this is a LEFT JOIN (no innerjoin=True):
    # suggestions without a category are still loaded.
    category: Mapped[Category | None] = relationship(lazy="joined")


class ProviderReport(Base):
    """Someone telling us that a listing is wrong, fake, closed or offensive.

    Anonymous on purpose, like suggestions: no user id and no IP address.
    """

    __tablename__ = "provider_reports"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    provider_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("providers.id", ondelete="CASCADE"))
    reason: Mapped[str] = mapped_column(Text)  # one of the values in schemas.ReportReason
    note: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    # Loaded in the same query: the admin list shows the provider's name and status.
    provider: Mapped[Provider] = relationship(lazy="joined", innerjoin=True)


class Story(Base):
    """A short post by a verified provider, shown for 24 hours.

    Expired rows stay in the table; every query filters on expires_at.
    """

    __tablename__ = "stories"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    provider_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("providers.id", ondelete="CASCADE"))
    text: Mapped[str] = mapped_column(Text)
    image_url: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class Banner(Base):
    """A provider's current offer. provider_id is the primary key, so a
    provider has at most one row; a new banner overwrites it."""

    __tablename__ = "banners"

    provider_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("providers.id", ondelete="CASCADE"), primary_key=True
    )
    title: Mapped[str] = mapped_column(Text)
    text: Mapped[str | None] = mapped_column(Text)
    discount_percent: Mapped[int | None] = mapped_column(SmallInteger)
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class Follow(Base):
    """One row = this user follows this provider. The primary key is both columns
    together, so the same follow cannot exist twice."""

    __tablename__ = "follows"

    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    provider_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("providers.id", ondelete="CASCADE"), primary_key=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class HireCheck(Base):
    """Hire check ("Did you hire them?"): created when a signed-in user taps WhatsApp or
    Call. answer stays None until the user replies in the app.

    answer is 'hired', 'not_yet' or 'no_answer' (they did not pick up).
    """

    __tablename__ = "hire_checks"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    provider_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("providers.id", ondelete="CASCADE"))
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    contact_type: Mapped[str] = mapped_column(Text)  # 'whatsapp' or 'call'
    contacted_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    answer: Mapped[str | None] = mapped_column(Text)
    answered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Place(Base):
    """A town or neighbourhood the assistant can centre a search on.

    The first rows were typed by hand (approximate centres); a GeoNames
    import replaces them later. See migration 0006.
    """

    __tablename__ = "places"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    slug: Mapped[str] = mapped_column(Text, unique=True)
    name_en: Mapped[str] = mapped_column(Text)
    name_ar: Mapped[str] = mapped_column(Text)
    # Other spellings people type: Arabizi, French, Arabic variants.
    aliases: Mapped[list[str]] = mapped_column(ARRAY(Text), server_default=text("'{}'"))
    kind: Mapped[str] = mapped_column(Text)  # 'city', 'town' or 'neighbourhood'
    district: Mapped[str] = mapped_column(Text)
    location = mapped_column(
        Geography(geometry_type="POINT", srid=4326, spatial_index=False), nullable=False
    )
    radius_m: Mapped[int] = mapped_column(Integer)  # roughly how wide the place is
    # Fair-price region (migration 0021): 'beirut', 'mount-lebanon', 'north',
    # 'south' or 'bekaa', from the district.
    region: Mapped[str] = mapped_column(Text)

    lat: Mapped[float] = column_property(func.ST_Y(cast(location, Geometry)))
    lng: Mapped[float] = column_property(func.ST_X(cast(location, Geometry)))


class AssistCache(Base):
    """A remembered AI answer. Keyed by a hash of the normalised sentence, so
    the sentence itself is not stored here."""

    __tablename__ = "assist_cache"

    text_hash: Mapped[str] = mapped_column(Text, primary_key=True)
    result: Mapped[dict] = mapped_column(JSONB)  # the checked AI answer
    model: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class AssistLog(Base):
    """One row per assistant request. No user id and no IP address.

    source: 'ai' (the AI was asked), 'cache' (remembered answer) or 'direct'
    (answered by our own code, no AI: the text was exactly a category or
    provider name, or the keyword fallback understood it).
    Only 'ai' rows have tokens and a cost.
    """

    __tablename__ = "assist_log"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    source: Mapped[str] = mapped_column(Text)
    model: Mapped[str | None] = mapped_column(Text)
    input_tokens: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    output_tokens: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    cache_read_tokens: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    cache_write_tokens: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    cost_usd: Mapped[Decimal] = mapped_column(Numeric(10, 6), server_default=text("0"))
    kind: Mapped[str] = mapped_column(Text)  # the response kind
    text_hash: Mapped[str] = mapped_column(Text)
    # The normalised sentence, stored only when the search found nothing:
    # the founder's "most wanted" list.
    wanted_text: Mapped[str | None] = mapped_column(Text)
    place_unknown: Mapped[str | None] = mapped_column(Text)  # a place name we could not find


class AssistQuota(Base):
    """How many AI requests one "who" made on one day (Lebanon time).

    `subject` is a keyed hash of the day plus the account, install id or IP
    (app/services/assist/quota.py), never the value itself. Rows older than a
    few days are deleted.
    """

    __tablename__ = "assist_quota"

    subject: Mapped[str] = mapped_column(Text, primary_key=True)
    day: Mapped[date] = mapped_column(Date, primary_key=True)
    used: Mapped[int] = mapped_column(Integer, server_default=text("0"))


class Claim(Base):
    """ "Is this your business? Claim it": a signed-in user asks to become the
    owner of a listing nobody owns. The founder approves or rejects it.

    status is 'pending', 'approved' or 'rejected'. The database allows only
    one 'pending' claim per user and listing (a partial unique index).
    """

    __tablename__ = "claims"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    provider_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("providers.id", ondelete="CASCADE"))
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    message: Mapped[str | None] = mapped_column(Text)
    verification_doc_url: Mapped[str | None] = mapped_column(Text)
    status: Mapped[str] = mapped_column(Text, server_default=text("'pending'"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # How an approved claim was proven: 'code' (a poster's one-time code),
    # 'call' or 'proof'. None while pending or rejected (migration 0020).
    method: Mapped[str | None] = mapped_column(Text)

    # Loaded in the same query: the admin list shows the listing's name and status.
    provider: Mapped[Provider] = relationship(lazy="joined", innerjoin=True)


class ClaimCode(Base):
    """A one-time claim code from a claim poster (migration 0020).

    Only the SHA-256 hash of the code is stored (app/services/claim_codes.py),
    like a password: the code itself is shown once, on the poster.
    """

    __tablename__ = "claim_codes"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    provider_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("providers.id", ondelete="CASCADE"))
    code_hash: Mapped[str] = mapped_column(Text, unique=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    claim_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("claims.id", ondelete="SET NULL"))


class PhoneSuggestion(Base):
    """ "Know their number? Add it": a phone number for a listing without one.

    Anonymous on purpose, like ProviderSuggestion: no user id and no IP.
    """

    __tablename__ = "phone_suggestions"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    provider_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("providers.id", ondelete="CASCADE"))
    phone: Mapped[str] = mapped_column(Text)
    note: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    # Loaded in the same query: the admin list shows which listing it is for.
    provider: Mapped[Provider] = relationship(lazy="joined", innerjoin=True)


class CaptureUser(Base):
    """A Supabase user who may use street capture (the founder, captains)."""

    __tablename__ = "capture_users"

    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    note: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class StreetCapture(Base):
    """One shop captured on the street: who, the private sign photo, and the outcome.

    outcome is 'created' (a new listing), 'phone_added' (the phone went onto
    a listing that was already there) or 'already_listed' (nothing changed).
    """

    __tablename__ = "street_captures"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    provider_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("providers.id", ondelete="CASCADE"))
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    photo_url: Mapped[str | None] = mapped_column(Text)
    outcome: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    provider: Mapped[Provider] = relationship(lazy="joined", innerjoin=True)


class SearchLog(Base):
    """One category searched in one area (for the admin's area coverage).

    No user id, no IP and no position: only the area (a `places` row) or None.
    """

    __tablename__ = "search_log"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    category_id: Mapped[int] = mapped_column(ForeignKey("categories.id", ondelete="CASCADE"))
    place_id: Mapped[int | None] = mapped_column(ForeignKey("places.id", ondelete="SET NULL"))


class PriceJob(Base):
    """One job people pay for, e.g. 'plumber.unblock-sink' (docs/FAIR_PRICE.md
    section 5). Loaded by scripts/import_price_estimates.py."""

    __tablename__ = "price_jobs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    slug: Mapped[str] = mapped_column(Text, unique=True)
    category_id: Mapped[int] = mapped_column(ForeignKey("categories.id"))
    name_en: Mapped[str] = mapped_column(Text)
    name_ar: Mapped[str | None] = mapped_column(Text)  # None until written
    unit: Mapped[str] = mapped_column(Text)  # visit, job, hour, ... percent
    includes: Mapped[str] = mapped_column(Text, server_default=text("'all'"))  # 'all' or 'labour'
    # Sanity range: anything outside is almost surely a typo. None for official prices.
    min_amount: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    max_amount: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    kind: Mapped[str] = mapped_column(Text, server_default=text("'survey'"))
    # The category's main job: used when a search names a category, not a job.
    is_main: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    window_days: Mapped[int] = mapped_column(Integer, server_default=text("182"))
    active: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))
    sort_order: Mapped[int] = mapped_column(Integer, server_default=text("0"))


class PriceEstimate(Base):
    """An approved Haddak desk estimate for one job in one region ("Haddak
    estimate, Nov 2026"). Only approved rows are imported, so all are public."""

    __tablename__ = "price_estimates"

    price_job_id: Mapped[int] = mapped_column(
        ForeignKey("price_jobs.id", ondelete="CASCADE"), primary_key=True
    )
    region: Mapped[str] = mapped_column(Text, primary_key=True)
    low: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    typical: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    high: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    as_of: Mapped[date] = mapped_column(Date)


class PriceSurvey(Base):
    """One price the founder collected from one business (FAIR_PRICE.md 6).

    Private: business_name and source_link never leave the backend; only
    medians and counts are shown.
    """

    __tablename__ = "price_survey"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    price_job_id: Mapped[int] = mapped_column(ForeignKey("price_jobs.id", ondelete="CASCADE"))
    region: Mapped[str] = mapped_column(Text)
    area: Mapped[str] = mapped_column(Text)
    business_name: Mapped[str] = mapped_column(Text)
    provider_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("providers.id", ondelete="SET NULL")
    )
    source: Mapped[str] = mapped_column(Text)
    source_link: Mapped[str | None] = mapped_column(Text)
    amount: Mapped[Decimal] = mapped_column(Numeric(14, 2))
    currency: Mapped[str] = mapped_column(Text)
    amount_usd: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    surveyed_on: Mapped[date] = mapped_column(Date)
    notes: Mapped[str | None] = mapped_column(Text)
    imported_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


# ---------- Menus, services and what Jarak knows (migration 0022, docs/RAG.md) ----------


class Offering(Base):
    """One menu item or service a business publishes (PUT /me/provider/offerings)."""

    __tablename__ = "offerings"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    provider_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("providers.id", ondelete="CASCADE"))
    kind: Mapped[str] = mapped_column(Text)  # 'item' or 'service'
    section: Mapped[str | None] = mapped_column(Text)
    name: Mapped[str] = mapped_column(Text)
    description: Mapped[str | None] = mapped_column(Text)
    # Amount and unit together, or neither (an item can be listed without a price).
    price_amount: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    price_unit: Mapped[str | None] = mapped_column(Text)
    price_currency: Mapped[str] = mapped_column(Text, server_default=text("'USD'"))
    # Set by our code when the name matches a fair-price job of the category.
    price_job_id: Mapped[int | None] = mapped_column(
        ForeignKey("price_jobs.id", ondelete="SET NULL")
    )
    sort_order: Mapped[int] = mapped_column(SmallInteger, server_default=text("0"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class HireFeedback(Base):
    """The quick questions after "Yes, I hired them": what they got, what they
    paid, stars for that item. One row per hire check; sending again replaces it."""

    __tablename__ = "hire_feedback"

    hire_check_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("hire_checks.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    provider_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("providers.id", ondelete="CASCADE"))
    offering_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("offerings.id", ondelete="SET NULL")
    )
    price_amount: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    price_currency: Mapped[str] = mapped_column(Text, server_default=text("'USD'"))
    rating: Mapped[int | None] = mapped_column(SmallInteger)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class KnowledgeChunk(Base):
    """One published fact in the index Jarak searches (app/services/knowledge.py).

    A copy, rebuilt from offerings, descriptions, prices, banners and stories;
    never edited by hand. search_text and tsv are computed by the database
    from `body` (generated columns). The `embedding` column (pgvector
    HALFVEC(512)) is not mapped here: it is written and read with plain SQL in
    knowledge.py, so the backend needs no extra package for the vector type.
    """

    __tablename__ = "knowledge_chunks"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    provider_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("providers.id", ondelete="CASCADE"))
    # offering, description, price_text, price_note, banner or story
    source: Mapped[str] = mapped_column(Text)
    offering_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("offerings.id", ondelete="CASCADE")
    )
    story_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("stories.id", ondelete="CASCADE"))
    # Named `text` like the column. Inside this class it hides sqlalchemy's
    # text(), so the defaults below are plain strings.
    text: Mapped[str] = mapped_column(Text)  # what a card shows
    body: Mapped[str] = mapped_column(Text)  # what is searched
    price_amount: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    price_unit: Mapped[str | None] = mapped_column(Text)
    price_currency: Mapped[str] = mapped_column(Text, server_default="USD")
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # pending (waiting for its vector), ready, failed, none (keyword-only)
    embedding_status: Mapped[str] = mapped_column(Text, server_default="none")
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
