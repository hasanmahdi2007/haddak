"""DEVELOPMENT ONLY: give some businesses near the app's test position a sample
menu, so the menu, Jarak's item answers and the owner's editor can be seen.

    python scripts/seed_menus.py

Refused unless DATABASE_URL is a local database (the same check as
scripts/import_price_estimates.py --include-unapproved): invented menus must
never reach real businesses. Running it again replaces the sample menus of the
same businesses. Makes the meaning vectors too when OPENAI_API_KEY is set
(a few hundred short texts: well under 1 cent).
"""

import random
import sys
from decimal import Decimal
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from sqlalchemy import func, select  # noqa: E402

from app.config import settings  # noqa: E402
from app.db import SessionLocal  # noqa: E402
from app.models import PUBLIC_STATUSES, Category, Offering, Provider  # noqa: E402
from app.services.geo import point_for_query  # noqa: E402
from app.services.knowledge import embed_pending, reindex_provider  # noqa: E402
from app.services.price_import import is_local_database_url  # noqa: E402

# The web app's position in development (around Hamra / Ras Beirut).
CENTRE = (33.8929, 35.4764)
RADIUS_M = 3000
PER_CATEGORY = 6

# category slug -> (section, name, typical USD price or None, unit)
MENUS: dict[str, list[tuple[str, str, float | None, str]]] = {
    "fast-food": [
        ("Burgers", "Classic beef burger", 8, "item"),
        ("Burgers", "Crispy chicken burger", 7, "item"),
        ("Sandwiches", "Chicken sub", 6, "item"),
        ("Sides", "Fries", 2.5, "item"),
        ("Sides", "Onion rings", 3, "item"),
        ("Meals", "Burger meal with fries and a drink", 11, "item"),
    ],
    "shawarma-manakish": [
        ("Sandwiches", "Chicken shawarma", 3.5, "item"),
        ("Sandwiches", "Meat shawarma", 4.5, "item"),
        ("Sandwiches", "Taouk sandwich", 4, "item"),
        ("Sandwiches", "Falafel sandwich", 1.5, "item"),
        ("Manakish", "Zaatar manousheh", 1.25, "item"),
        ("Manakish", "Cheese manousheh", 2, "item"),
    ],
    "restaurant": [
        ("Mezze", "Hummus", 4, "item"),
        ("Mezze", "Fattoush", 5, "item"),
        ("Mezze", "Tabbouleh", 5, "item"),
        ("Grills", "Mixed grill for one", 16, "item"),
        ("Grills", "Grilled half chicken", 10, "item"),
        ("Mains", "Moujaddara", None, "item"),
    ],
    "cafe": [
        ("Coffee", "Espresso", 2.5, "item"),
        ("Coffee", "Cappuccino", 3.5, "item"),
        ("Coffee", "Iced latte", 4.5, "item"),
        ("Bakery", "Plain croissant", 2, "item"),
        ("Sweets", "Chocolate cake slice", 4, "item"),
    ],
    "bakery": [
        ("Manakish", "منقوشة زعتر", 1, "item"),
        ("Manakish", "منقوشة جبنة", 1.5, "item"),
        ("Bread", "Ka'ak", 1, "item"),
        ("Pastry", "Butter croissant", 1.5, "item"),
    ],
    "phone-shop": [
        ("Cases", "iPhone 15 silicone case", 8, "item"),
        ("Chargers", "Samsung fast charger 25W", 12, "item"),
        ("Protection", "Screen protector", 4, "item"),
    ],
}


def main() -> int:
    if not is_local_database_url(settings.database_url):
        print("Refusing: DATABASE_URL is not a local database. Sample menus are for development.")
        return 1
    random.seed(7)  # the same "prices" on every run
    with SessionLocal() as db:
        centre = point_for_query(*CENTRE)
        done = 0
        for slug, menu in MENUS.items():
            category_id = db.scalar(select(Category.id).where(Category.slug == slug))
            if category_id is None:
                continue
            providers = db.scalars(
                select(Provider)
                .where(
                    Provider.category_id == category_id,
                    Provider.status.in_(PUBLIC_STATUSES),
                    func.ST_DWithin(Provider.location, centre, RADIUS_M),
                )
                .order_by(func.ST_Distance(Provider.location, centre))
                .limit(PER_CATEGORY)
            )
            for provider in providers:
                db.query(Offering).filter(Offering.provider_id == provider.id).delete()
                # Each place gets most of the menu, with its own prices (±25%).
                for position, (section, name, price, unit) in enumerate(menu):
                    if random.random() < 0.2:
                        continue
                    amount = None
                    if price is not None and random.random() > 0.15:
                        amount = Decimal(str(round(price * random.uniform(0.75, 1.25) * 2) / 2))
                    db.add(
                        Offering(
                            provider_id=provider.id,
                            kind="item",
                            section=section,
                            name=name,
                            price_amount=amount,
                            price_unit=unit if amount is not None else None,
                            sort_order=position,
                        )
                    )
                db.flush()
                reindex_provider(db, provider.id)
                done += 1
                print(f"  {slug}: {provider.name}")
        db.commit()
        made = 0
        while saved := embed_pending(db):
            made += saved
    print(f"Done: sample menus for {done} businesses, {made} vectors made.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
