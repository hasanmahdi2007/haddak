"""Update price_estimates_2026-11.csv from evidence_2026-11.csv.

    python docs/price-survey/apply_evidence.py

The evidence file holds one real price per row, with its link. The numbers
below are decided by reading that evidence job by job (the median where
there are several points, the range widened to what shops really charge),
not computed blindly: a few points from one upscale salon must not set the
typical price. Jobs not listed here keep their earlier estimate.

Regions: a job's regional rows are its Beirut numbers times a factor. The
factor is the job's own (from official per-governorate prices, or real
regional evidence) when listed in REGION_FACTORS, otherwise the factor the
earlier estimate used. A job in OFFICIAL has the same price everywhere.
"""

import csv
from collections import defaultdict
from pathlib import Path

HERE = Path(__file__).parent
ESTIMATES = HERE / "price_estimates_2026-11.csv"
EVIDENCE = HERE / "evidence_2026-11.csv"
REGIONS = ["beirut", "mount-lebanon", "north", "south", "bekaa"]

# job: (low, typical, high, confidence, note) for Beirut.
DECISIONS = {
    # personal care (Fresha booking pages, Nov 2026)
    "barber.haircut": (10, 16, 25, "medium", "Fresha: 4 Mount Lebanon barbers $10-22; Numbeo Beirut crowd $20 (13-25); Bekaa $5-10."),
    "barber.beard": (5, 7, 10, "medium", "Fresha: 5 venues $5-10."),
    "barber.haircut-beard": (15, 22, 30, "medium", "Fresha: 7 barbers $15-28, median $25."),
    "barber.kids-haircut": (6, 9, 13, "low", "One Fresha barber: $12.50 (under 8). Rest judgment."),
    "nail-salon.manicure": (10, 15, 20, "medium", "Fresha: $10, $18, $19 (Beirut and Hazmieh)."),
    "nail-salon.pedicure": (13, 20, 26, "medium", "Fresha: $15, $23, $25."),
    "nail-salon.gel-hands": (12, 17, 30, "medium", "Fresha: $12, $15; a premium non-toxic line $35."),
    "nail-salon.acrylic-set": (30, 40, 60, "low", "One Fresha 'classic set' $45 (may not be acrylic)."),
    "hair-salon.blow-dry": (7, 10, 15, "medium", "Fresha: 6 salons $7-13, most $10."),
    "hair-salon.womens-haircut": (17, 35, 65, "medium", "Numbeo Beirut crowd $40 (17-65); salons from $10 to from $60."),
    "dermatologist.laser-underarms": (10, 30, 100, "low", "Salons $10-20 a session; an aesthetics clinic $100."),
    # electronics (shop websites, prices in USD)
    "computer-shop.wireless-mouse": (8, 9.5, 13, "medium", "PCandParts and Ayoub: Logitech M185/M171 $9-9.50, others $9-12."),
    "computer-shop.ssd-500gb": (80, 95, 110, "medium", "Kingston NV3 500 GB $89 (PCandParts) and $105 (Ayoub); 480 GB SATA $84."),
    "computer-shop.entry-laptop": (400, 455, 520, "medium", "Core i3 8 GB laptops: $410, $455, $469 (Ayoub, PCandParts)."),
    "electronics-shop.hdmi-2m": (3, 7, 12, "medium", "Branded 2 m cables $10-11 online; generic ones in shops cost less."),
    "electronics-shop.power-bank-20000": (15, 25, 35, "medium", "Philips $17, Belkin $31-33."),
    "electronics-shop.extension-4": (5, 10, 22, "medium", "4-socket strips: $12 (10 m cable), Belkin surge strip $22; generic ones cheaper."),
    "phone-shop.screen-protector": (3, 6, 10, "medium", "Glass protectors $3.95-9 online; fitting usually free."),
    "phone-shop.usb-c-cable": (3, 5, 10, "medium", "USB-C 1 m: $4, $5, $9."),
    "phone-shop.earbuds": (15, 19, 30, "medium", "Budget earbuds $18-21 (Genius, AWEI, Havit)."),
    "bookshop.paperback-novel": (12, 17, 25, "medium", "Librairie Antoine regular prices $13.85-24.63 (before VAT)."),
    # food
    "arabic-sweets.knefeh": (2, 3, 4.5, "low", "Hallab (premium) $4 for knefeh in ka'ak; ordinary shops less."),
    "arabic-sweets.baklava-kg": (18, 26, 38, "low", "Hallab mixed baklava tray about $33/kg (premium); others $18-28 a box."),
    "cafe.cappuccino": (2.5, 4.5, 7, "medium", "Numbeo Beirut crowd $5.14 (2-8), Lebanon $4.50; menus $2.50-5.50."),
    "cafe.espresso": (1.5, 2.5, 3.5, "low", "$1.70 (crowd average) to $3 (café menu)."),
    "shawarma-manakish.chicken-shawarma": (3, 4, 6, "low", "$3.24 (11-shop survey, about 2023) to $3-6 (2026 guide)."),
    "shawarma-manakish.manousheh-zaatar": (1, 1.75, 3, "low", "2026 guide: $1-3 at bakeries."),
    "bakery.arabic-bread-bundle": (0.89, 0.89, 0.89, "high", "Official price 80,000 LBP per large bundle since 2026-09-17."),
    # groceries (Ministry of Economy: Oct 2026 beef, May 2026 eggs and tomatoes, Feb-Mar 2026 lemons, Apr 2025 per governorate)
    "butcher.beef-kg": (13, 14.75, 18, "high", "Ministry of Economy 2026-10-16: local fresh beef about 1.32 million LBP/kg."),
    "supermarket.beef-kg": (10.5, 11.5, 16, "medium", "Ministry 2026-10-16: imported chilled beef 1.03 million LBP/kg."),
    "butcher.minced-beef-kg": (10, 12, 15, "medium", "Spinneys $10.99/kg; butchers' local beef costs more."),
    "supermarket.chicken-kg": (3.5, 4.2, 5.5, "medium", "Ministry Apr 2025: whole chicken $3.84/kg in Beirut; food prices +13% a year since."),
    "butcher.chicken-kg": (3.5, 4.2, 5.5, "medium", "As supermarket chicken (Ministry Apr 2025, +13%)."),
    "supermarket.eggs-12": (2.2, 3, 4, "medium", "Ministry May 2026: 30 eggs $4.94 (trays); Numbeo crowd 12 large $3.92 Beirut, $3.49 Lebanon (branded packs)." ),
    "mini-market.eggs-12": (2.5, 3.3, 4.3, "medium", "Supermarket price plus the usual mini-market margin."),
    "supermarket.tomatoes-kg": (0.9, 1.4, 2.2, "medium", "Ministry May 2026: Beirut 125,000 LBP/kg ($1.40); winter Feb-Mar 2026 up to $2.10. Seasonal."),
    "greengrocer.tomatoes-kg": (0.8, 1.3, 2.1, "medium", "As supermarket; seasonal."),
    "greengrocer.potatoes-kg": (0.7, 0.95, 1.3, "medium", "Ministry Apr 2025 Beirut $0.79 (+13% since); Numbeo crowd $1.32."),
    "supermarket.potatoes-kg": (0.75, 1, 1.4, "medium", "Ministry Apr 2025 Beirut $0.79 (+13% since); Numbeo crowd $1.32."),
    "greengrocer.lemons-kg": (0.7, 1.1, 2.2, "medium", "Ministry fatouch index Feb-Mar 2026: 79,000-109,000 LBP/kg; Spinneys $2.12."),
    # official and regulated
    "fuel-station.gasoline-95-20l": (25.05, 25.05, 25.05, "high", "Official table 2026-11-24: 2,242,000 LBP. Changes about twice a week."),
    "fuel-station.gasoline-98-20l": (25.25, 25.25, 25.25, "high", "Official table 2026-11-24: 2,260,000 LBP."),
    "fuel-station.diesel-20l": (26.78, 26.78, 26.78, "high", "Official table 2026-11-24: 2,397,000 LBP."),
    "gas-cylinders.cylinder-10kg": (18.16, 18.16, 18.16, "high", "Official table 2026-11-24: 1,625,000 LBP; delivery extra."),
    "generator.kwh-tariff": (0.59, 0.59, 0.65, "high", "Ministry of Energy October tariff: 52,622 LBP/kWh in cities, 57,884 in villages and above 700 m."),
    "generator.fixed-fee-5a": (4.3, 4.3, 4.3, "high", "Ministry of Energy September 2026: 385,000 LBP for 5 A (10 A: 685,000)."),
    "driving-school.course": (350, 400, 450, "medium", "2025 report: $400-450 near Beirut, $350 in outer regions; ministry cap $400."),
    "driving-school.hour": (15, 15, 30, "medium", "Official rate $15 an hour; some schools charge more."),
    # lessons and fitness
    "math-tutoring.hour-school": (10, 18, 35, "medium", "Lebanon24: private $15-45, institutes $9-15; Apprentus: 6 Beirut maths tutors median about $29."),
    "math-tutoring.hour-official-exams": (15, 25, 45, "medium", "Lebanon24: $15-45 an hour for official-exam subjects."),
    "physics-tutoring.hour-school": (10, 18, 35, "medium", "Same market as maths; Apprentus science tutors median about $29, Marjayoun $23."),
    "physics-tutoring.hour-official-exams": (15, 25, 45, "low", "Same market as maths (Lebanon24)."),
    "yoga.drop-in": (12, 15, 20, "medium", "Four Beirut studios: $15-16 a class."),
    "yoga.month": (100, 125, 150, "medium", "Beirut studios: unlimited $120-133; 10 classes $140."),
    # health
    "dentist.cleaning": (30, 45, 70, "low", "A Beirut price list: cleaning from $30."),
    "dentist.filling": (40, 55, 90, "low", "A Beirut price list: composite filling from $40."),
    "dentist.root-canal-molar": (100, 150, 300, "low", "One Beirut clinic's 2026 page: molar $100-120; other guides higher."),
        # trades and power
    "pest-control.cockroach-apartment": (35, 45, 70, "low", "Schtager online: crawling-insect treatment from $40 + 11% VAT."),
    "ac-repair.service-split": (25, 40, 75, "medium", "Fix It Beirut (premium company, May 2026): $30-60 a unit; M3allem AC cleaning $75 (Jounieh); another Beirut company $30-60."),
    "batteries-inverters.lithium-5kwh": (700, 900, 1200, "low", "Seller guides: $900-1,200 for 5 kWh; OLX asking prices seen earlier $700-1,100."),
    "appliance-store.washer-7kg": (265, 300, 400, "medium", "New 7 kg washers: $265-370 (Abed Tahan TCL $299, other shops and dealer ads, Nov 2026)."),
    "appliance-store.fridge-400l": (380, 480, 650, "medium", "Abed Tahan TCL fridges $399-649; dealer ads $399-400 for 17 ft (about 480 L)."),
    "car-electrician.battery-70ah": (70, 100, 140, "low", "A Bosch battery ad $102 (Ah not stated). Rest judgment."),
    "car-rental.economy-day": (30, 40, 75, "low", "Booking sites: about $35/day off-season, $57/day year average; summer higher."),
    "sports-shop.yoga-mat": (8, 16, 55, "medium", "Decathlon Lebanon: 4 mm mat $15.59, 8 mm mat $54.53."),
    "sports-shop.dumbbell-kg": (2.5, 4.5, 6.5, "medium", "Decathlon: $4.60-6.56 per kg (heavier sets cheaper per kg); plain iron weights in local shops cost less."),
    "sports-shop.football": (8, 15, 35, "medium", "Decathlon: training ball $15.03, match ball $60."),
    "pet-shop.cat-litter-10l": (5.5, 7, 9, "medium", "Petriotics: 10 L litters $5.59-9.00."),
    "pet-shop.dry-dog-food-3kg": (12, 20, 30, "medium", "Petriotics: Brit 3 kg $13.01, Pro Plan 3 kg $23.99."),
    "pet-shop.dry-cat-food-2kg": (10, 16, 25, "medium", "Petriotics: 2 kg bags $10.69-24.99."),
    "appliance-store.split-ac-12000": (400, 480, 610, "medium", "Abed Tahan: TCL inverter $399-499, LG dual inverter $609."),
    "ac-repair.install-split": (50, 90, 200, "low", "Abed Tahan installs for $55 (many shops free); Fix It Beirut (premium company, May 2026): $120-280 with piping."),
    "lighting.rechargeable-lamp": (8, 14, 20, "medium", "Mobileleb: rechargeable emergency lights $13-16."),
    "lighting.led-strip-5m": (6, 10, 30, "medium", "5 m strips: $7.99-8 basic, $29-45 smart brands."),
    "toy-shop.rc-car": (15, 30, 70, "medium", "Lebanese toy shops: $29.99, $39, $69."),
    "toy-shop.puzzle-500": (8, 12, 20, "low", "A new sealed 500-piece puzzle ad: $11."),
    "general-practitioner.consultation": (25, 35, 50, "medium", "Order of Physicians minimum about $20 GP / $25 specialist (2023); reported Beirut tariff 3 million LBP ($34) GP; NSSF pays $36 (2026)."),
    "pediatrician.consultation": (30, 45, 60, "low", "Specialist: Order minimum $25 (2023), reported Beirut tariff 4 million LBP ($45)."),
    "dermatologist.consultation": (35, 50, 70, "low", "Specialist: reported Beirut tariff 4 million LBP ($45); dermatologists often above."),
    "general-practitioner.home-visit": (50, 70, 100, "medium", "Order of Physicians minimum $50 by day, $100 at night."),
    "personal-trainer.session": (15, 25, 40, "low", "A Beirut gym: 12 private sessions $200 in 2022 ($17 each); prices up since."),
    "personal-trainer.month-12": (180, 260, 400, "low", "12 sessions $200 in 2022; prices up since."),
    "spa-massage.massage-60": (40, 50, 75, "medium", "Fresha: 1-hour massages $40, $50, $50, $75; from $50 (Swedish)." ),
    "spa-massage.facial": (25, 55, 90, "medium", "Fresha: 12 facials $25-120, median about $55."),
    "clothes.basic-tshirt": (5, 10, 20, "low", "Zara Lebanon basic tee $19 (mid-high brand); local shops and mass brands cheaper."),
    "clothes.jeans": (15, 30, 70, "low", "Zara Lebanon $50; Levi's-type $70 (Numbeo); local shops cheaper."),
    "car-parts.oil-filter": (5, 9, 19, "medium", "Parts dealers: Mann, Knecht, Mahle $7-19; Marapco $8.20."),
    "car-parts.front-pads-part": (15, 30, 60, "low", "Dealer ads: ceramic pads $15-55."),
    "perfume-cosmetics.sunscreen-50ml": (9, 18, 28, "medium", "Pharmacy brands 50 ml: $9.16 budget, COSRX $18 (Daouk), Avene $20-31."),
    "hair-salon.root-colour": (20, 35, 60, "low", "Fresha: from $25, from $40; $15 when the client brings the dye."),
    "supermarket.milk-1l": (1.5, 2, 3, "medium", "Numbeo crowd: milk 1 L $2.05 Beirut (1.50-3.00), $1.87 Lebanon."),
    "mini-market.milk-1l": (1.8, 2.2, 3, "medium", "Supermarket price plus a small margin (Numbeo $2.05)."),
    "fast-food.burger-meal": (7, 10, 13, "medium", "Numbeo crowd: fast-food combo $10 (9-13)."),
    "water-delivery.bottles-6x1-5l": (2.5, 2.8, 4, "high", "Sohat official shop: 6 x 1.5 L LBP 240,000 ($2.68) delivered; Numbeo single bottle $0.77."),
    "nursery.full-day-month": (250, 450, 950, "low", "Annahar: up to $500 a month; Numbeo private preschools $915 (400-1,179)."),
    "shoes.sneakers": (25, 50, 150, "low", "Nike running shoes $155 (Numbeo); unbranded far less."),
    "shoes.mens-leather": (50, 90, 150, "low", "Numbeo crowd $148 (60-306) for business shoes; local makers less."),
    "cleaning.hourly": (5.5, 7, 9, "medium", "Numbeo crowd: household cleaning $7/hour (5.50-9.00)."),
    "hair-salon.keratin": (50, 80, 150, "medium", "Fresha: from $50 (North), $80 (Abra), $80 (Chouaifet)."),
    "french-tutoring.hour": (12, 25, 40, "medium", "Apprentus: Beirut French tutors about $27-29, Jounieh $30-41."),
    "english-tutoring.hour": (10, 18, 30, "low", "Apprentus: kids' English $13 (Baabda); same market as other subjects."),
    "language-school.private-hour": (12, 22, 40, "medium", "Apprentus: language tutors $19-40 (Zahle and Amioun about $19-20, Beirut $26-40)."),
    "piano-lessons.hour": (20, 35, 70, "low", "Apprentus: piano $70 (Beirut), $34 (Tripoli)."),
    "insurance.car-compulsory": (35, 35, 40, "medium", "National compulsory insurance $35, unchanged since March 2023 (check the 2026 ministry app)."),
    "plumber.visit-fee": (10, 15, 25, "low", "Fix It Beirut (premium company, May 2026): $20 inspection credited to the job; many plumbers charge less or nothing if they do the job."),
    "electrician.visit-fee": (10, 15, 25, "low", "Fix It Beirut (premium company, May 2026): $20 inspection credited to the job."),
    "ac-repair.visit-fee": (10, 15, 25, "low", "Fix It Beirut (premium company, May 2026): $20 inspection."),
    "plumber.unblock-sink": (15, 30, 80, "low", "Fix It Beirut (premium company, May 2026): small plumbing jobs $40-120; M3allem plumber booking $60. Ordinary plumbers charge less."),
    "plumber.replace-mixer-tap": (10, 20, 45, "low", "Labour only. Fix It Beirut (premium company, May 2026): small plumbing jobs $40-120 including the visit."),
    "plumber.water-heater-element": (15, 30, 60, "low", "Labour only. Fix It Beirut (premium company, May 2026): water heater repair $60-250 including parts and replacements."),
    "plumber.fix-leaking-pipe": (20, 40, 100, "low", "Fix It Beirut (premium company, May 2026): small plumbing repairs $40-120."),
    "electrician.install-socket": (5, 15, 40, "low", "Fix It Beirut (premium company, May 2026): $30-100 for a single fixture visit; M3allem electrician $45; a socket within a larger job costs much less."),
    "electrician.install-ceiling-light": (10, 25, 60, "low", "Fix It Beirut (premium company, May 2026): $40-150 per fixture (premium)."),
    "electrician.distribution-board": (60, 120, 300, "low", "Labour only. Fix It Beirut (premium company, May 2026): panel upgrades $200-800 with materials."),
    "ac-repair.refill-gas": (40, 70, 120, "low", "Fix It Beirut (premium company, May 2026): $60-120 a unit depending on gas type."),
    "painter.room": (120, 200, 300, "medium", "Fix It Beirut (premium company, May 2026): $120-280 a room (10-15 m2, two coats); M3allem painter $120."),
    "tiler.floor-per-m2": (7, 12, 25, "low", "Fix It Beirut (premium company, May 2026): $15-40 per m2 labour (premium); ordinary tilers charge less."),
    "tiler.wall-per-m2": (8, 13, 28, "low", "Floor rate plus a little; Fix It Beirut (premium company, May 2026): $15-40 per m2."),
    "carpenter.assemble-wardrobe": (25, 50, 90, "low", "Fix It Beirut (premium company, May 2026): $25-80 per flat-pack piece."),
    "cleaning.deep-clean-apartment": (70, 110, 200, "low", "M3allem deep-cleaning booking $90 (Verdun); cleaners $7/hour (Numbeo)."),
    "medical-lab.cbc": (4, 6, 9, "medium", "Health Ministry lab tariff x $0.09 per L (Social Security rate) = $4.05; news: about $4.5 now, $7 before 2019. Cash patients pay a little more."),
    "medical-lab.lipid-profile": (7, 10, 15, "medium", "Health Ministry lab tariff x $0.09 per L (Social Security rate): lipid panel 85 L = $7.65."),
    "medical-lab.hba1c": (10, 14, 20, "medium", "Health Ministry lab tariff x $0.09 per L (Social Security rate): 140 L = $12.60."),
    "medical-lab.vitamin-d": (18, 24, 35, "medium", "Health Ministry lab tariff x $0.09 per L (Social Security rate): 235 L = $21.15."),
    "furniture.sofa-3-seat": (220, 380, 800, "medium", "Beauty Home: 7 three-seaters $222-484 (median $355); premium shops more."),
    "furniture.double-bed": (150, 300, 600, "low", "New frames on classifieds: metal $150, slatted $320, upholstered 160x200 $450."),
    "furniture.dining-table-6": (250, 500, 1000, "low", "Beauty Home set with buffet and mirror $649; refurbished $190, used $600."),
    "toy-shop.doll": (6, 17, 40, "medium", "PlayOne: 7 dolls $5.50-43, Barbie Fashionistas $17."),
    "stationery.a4-paper-ream": (3.6, 5, 7, "medium", "Ezorder 80g ream $3.65; school booklist $7."),
    "bags-accessories.school-backpack": (15, 30, 60, "medium", "PlayOne: $16-139, mostly $18-49; another shop $30."),
    "electrical-supplies.led-bulb-12w": (1.5, 2.5, 3.5, "medium", "Online shops: 12W LED bulbs $1.50, $2.85, $3."),
    "florist.bouquet-12-roses": (25, 40, 75, "low", "Exotica bouquets $41-78 (premium chain); street florists less."),
    "fast-food.pizza-medium": (6, 9, 14, "low", "Meals on Wheels Margherita $9.50."),
    "roastery.arabic-coffee-kg": (11, 14, 20, "medium", "Super Brasil with cardamom 400 g $5.75 = $14.40/kg."),
    "party-supplies.helium-balloon": (1.5, 2, 4, "low", "Classified: 5 helium balloons $8."),
    "car-rental.economy-month": (500, 700, 900, "medium", "Picanto $18-25/day with 7-10 day minimum; corporate long-term $27/day."),
    "event-venue.wedding-per-person": (50, 85, 130, "medium", "An-Nahar 2026: wedding food $60-120 per person (150 guests)."),
    "roastery.mixed-nuts-kg": (12, 22, 35, "low", "Al Rifai (premium) regular mix $31/kg, deluxe $50; local roasteries and peanut-heavy mixes cheaper."),
    "supermarket.mixed-nuts-kg": (12, 22, 35, "low", "Sugared nut mix $24/kg; Al Rifai regular $31/kg."),
    "perfume-cosmetics.lipstick": (4, 12, 35, "medium", "Daouk: 9 matte lipsticks $3.66-35.41, median about $12."),
    "bookshop.kids-picture-book": (6, 10, 20, "medium", "Antoine: picture and board books mostly $6-16."),
    "kids-clothes.pyjamas": (8, 15, 35, "low", "Carter's $17-46 (imported brand); local shops less."),
    "kids-clothes.tshirt": (4, 8, 25, "low", "Carter's and Oshkosh tees $23-26; local shops a fraction of that."),
    "car-wash.exterior": (4.5, 5.5, 8, "high", "TotalEnergies station price list (4 levels by station): Wash & Go 400,000-500,000 LBP; cheapest stations 400,000."),
    "car-wash.full": (4.5, 10, 13, "high", "TotalEnergies station price list (4 levels by station): manual wash 400,000-700,000 LBP plus interior vacuum 350,000 = $9.50-11.70 in Beirut."),
    "car-parts.engine-oil-4l": (25, 30, 45, "medium", "TotalEnergies list: Quartz 4L 2.3-3.5 million LBP ($25.70-39.10)."),
    "bags-accessories.wallet": (5, 20, 45, "medium", "Classifieds: new leather wallets $18-23 (Dbaye), ALDO $42."),
    "jewellery.silver-ring": (10, 25, 65, "medium", "Silver rings mostly $10-50 on classifieds; online $22-65."),
    "movers.apartment-in-city": (100, 200, 400, "low", "One mover ad: $100 with packing (size not stated)."),
    "dentist.zirconia-crown": (220, 350, 600, "medium", "Clinic prices on WhatClinic: $235-447 (Jounieh), $402-503 (Beirut), premium clinic $1,005-1,508; PlacidWay 2026 $280-450."),
    "dentist.extraction": (25, 40, 80, "low", "Wisdom tooth extraction from $50 at Beirut clinics; a simple extraction costs less."),
    "restaurant.hummus": (3, 5, 8, "low", "Bayt Em Nazih menu: hummus $5, with meat $9."),
    "restaurant.fattoush": (3, 4.5, 8, "low", "Bayt Em Nazih menu: small fattoush $4-5."),
    "juice-ice-cream.orange-juice-small": (2.5, 4, 6, "low", "Restaurant fresh orange juice $5-6; juice bars cheaper."),
    "solar.system-5kw": (4500, 6500, 9000, "low", "Installer guide: 5 kW with 10 kWh battery $5,500-9,000 (Tripoli); mid-size systems $3,200-5,500."),
}

# Region factors (multiplied by the Beirut numbers), from official
# per-governorate prices (Ministry of Economy bulletin, April 2025) or real
# regional evidence. Order: mount-lebanon, north, south, bekaa.
REGION_FACTORS = {
    "car-wash.exterior": (0.95, 0.8, 0.8, 0.8),  # TotalEnergies levels: Tripoli/Damour cheapest
    "car-wash.full": (0.9, 0.6, 0.65, 0.65),  # level 4 stations (Tripoli, Damour) 400,000 LBP, no vacuum
    "supermarket.eggs-12": (0.89, 0.82, 0.84, 0.73),
    "mini-market.eggs-12": (0.89, 0.82, 0.84, 0.73),
    "supermarket.chicken-kg": (0.98, 0.98, 0.87, 0.85),
    "butcher.chicken-kg": (0.98, 0.98, 0.87, 0.85),
    "greengrocer.potatoes-kg": (0.89, 0.89, 0.87, 0.88),
    "supermarket.potatoes-kg": (0.89, 0.89, 0.87, 0.88),
    "greengrocer.lemons-kg": (1.15, 0.92, 0.68, 0.90),
    "greengrocer.tomatoes-kg": (0.85, 0.65, 0.68, 0.78),
    "supermarket.tomatoes-kg": (0.85, 0.65, 0.68, 0.78),
    "barber.haircut": (1.0, 0.7, 0.7, 0.55),
    "math-tutoring.hour-school": (0.95, 0.55, 0.7, 0.6),
    "driving-school.course": (1.0, 0.875, 0.875, 0.875),
}

# Same price in every region (set nationally).
OFFICIAL = {
    "fuel-station.gasoline-95-20l", "fuel-station.gasoline-98-20l", "fuel-station.diesel-20l",
    "gas-cylinders.cylinder-10kg", "bakery.arabic-bread-bundle", "generator.fixed-fee-5a",
    "generator.kwh-tariff",
}


def money(value: float) -> str:
    return f"{round(value, 2):g}"


def main() -> None:
    rows = list(csv.DictReader(ESTIMATES.open(encoding="utf-8")))
    fields = list(rows[0].keys())
    evidence = defaultdict(list)
    for e in csv.DictReader(EVIDENCE.open(encoding="utf-8")):
        evidence[e["job_slug"]].append(e)

    # Copy the Beirut typical prices before the loop changes them. (Keeping
    # references to the rows instead would read the new Beirut price when the
    # regional rows come later, which gives the wrong regional factor.)
    beirut_old = {r["job_slug"]: float(r["typical"]) for r in rows if r["region"] == "beirut"}
    changed = 0
    for row in rows:
        job, region = row["job_slug"], row["region"]
        if job not in DECISIONS:
            continue
        low, typical, high, confidence, note = DECISIONS[job]
        if job in OFFICIAL or region == "beirut":
            factor = 1.0
        elif job in REGION_FACTORS:
            factor = REGION_FACTORS[job][REGIONS.index(region) - 1]
        elif row["basis"] == "evidence-regional":
            # Already updated by an earlier run: reuse the factor written
            # in the note, so running the script twice changes nothing.
            factor = float(row["notes"].rsplit("Region factor x", 1)[1].rstrip("."))
        else:
            # Keep the factor the earlier estimate used for this region.
            old_typical = beirut_old[job] or 1.0
            factor = round(float(row["typical"]) / old_typical, 3)
        urls = []
        for e in evidence.get(job, []):
            if e["source_url"] not in urls:
                urls.append(e["source_url"])
        row.update(
            low=money(low * factor),
            typical=money(typical * factor),
            high=money(high * factor),
            confidence=confidence,
            basis="evidence" if region == "beirut" or job in OFFICIAL else "evidence-regional",
            notes=note if region == "beirut" or job in OFFICIAL else f"{note} Region factor x{factor:g}.",
            sources=" ".join(urls[:4]),
        )
        changed += 1

    with ESTIMATES.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=fields)
        writer.writeheader()
        writer.writerows(rows)
    print(f"{len(DECISIONS)} jobs decided from evidence, {changed} rows updated")


if __name__ == "__main__":
    main()
