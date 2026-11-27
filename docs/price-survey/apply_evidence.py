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
    "shawarma-manakish.chicken-shawarma": (3, 4, 6, "medium", "Harbs Bakery (Beirut) large chicken shawarma $4; 2026 street-food guide $3-6."),
    "shawarma-manakish.manousheh-zaatar": (1, 1.75, 3, "medium", "Harbs Bakery (Beirut) zaatar $1.67; 2026 guide: $1-3 at bakeries."),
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
    "dentist.filling": (20, 45, 90, "low", "Beirut price list: composite filling from $40; a clinic on WhatClinic lists fillings from $20 (1 surface) to $28 (3 surfaces)."),
    "dentist.root-canal-molar": (100, 150, 300, "low", "One Beirut clinic's 2026 page: molar $100-120; other guides higher."),
        # trades and power
    "pest-control.cockroach-apartment": (30, 40, 70, "medium", "Service ads: insect spraying $35, $40; $60 with a one-year warranty."),
    "ac-repair.service-split": (25, 40, 75, "medium", "Fix It Beirut (premium company, May 2026): $30-60 a unit; M3allem AC cleaning $75 (Jounieh); another Beirut company $30-60."),
    "batteries-inverters.lithium-5kwh": (700, 900, 1200, "low", "Seller guides: $900-1,200 for 5 kWh; OLX asking prices seen earlier $700-1,100."),
    "appliance-store.washer-7kg": (265, 300, 400, "medium", "New 7 kg washers: $265-370 (Abed Tahan TCL $299, other shops and dealer ads, Nov 2026)."),
    "appliance-store.fridge-400l": (380, 480, 650, "medium", "Abed Tahan TCL fridges $399-649; dealer ads $399-400 for 17 ft (about 480 L)."),
    "car-electrician.battery-70ah": (75, 105, 150, "medium", "Varta 71Ah $131.70, 80Ah $146.85 (Wakilni); 45Ah batteries $54; local brands in between."),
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
    "toy-shop.puzzle-500": (8, 14, 20, "medium", "Clementoni 500-piece puzzles $17 (Wakilni); a sealed 500-piece puzzle ad $11."),
    "general-practitioner.consultation": (25, 35, 50, "medium", "Order of Physicians minimum $20 GP / $25 specialist (restated as current in 2024); reported Beirut tariff 3 million LBP ($34) GP; NSSF pays $36 (2026)."),
    "pediatrician.consultation": (30, 45, 60, "low", "Specialist: Order minimum $25 (current in 2024); reported Beirut tariff 4 million LBP ($45); hospital clinics $60-100 (2024)."),
    "dermatologist.consultation": (35, 50, 70, "low", "Specialist: reported Beirut tariff 4 million LBP ($45); dermatologists often above."),
    "general-practitioner.home-visit": (50, 70, 100, "medium", "Order of Physicians minimum $50 by day, $100 at night."),
    "personal-trainer.session": (20, 35, 50, "medium", "2026 Beirut gym guide: $30-40 a session; NuFit (Hazmieh) $40; Superprof Lebanon average about $40 an hour."),
    "personal-trainer.month-12": (200, 360, 500, "low", "12 sessions at $30-40 each (2026 gym guide); packages cost less per session."),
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
    "shoes.sneakers": (25, 60, 150, "medium", "Branded entry running shoes $62-99 (Nike, Adidas on Wakilni); Nike premium $149-155; unbranded far less."),
    "shoes.mens-leather": (50, 90, 150, "low", "Numbeo crowd $148 (60-306) for business shoes; local makers less."),
    "cleaning.hourly": (5.5, 7, 9, "medium", "Numbeo crowd: household cleaning $7/hour (5.50-9.00)."),
    "hair-salon.keratin": (50, 80, 150, "medium", "Fresha: from $50 (North), $80 (Abra), $80 (Chouaifet)."),
    "french-tutoring.hour": (12, 25, 40, "medium", "Apprentus: Beirut French tutors about $27-29, Jounieh $30-41."),
    "english-tutoring.hour": (12, 22, 40, "medium", "Apprentus Beirut English tutors EUR 19-36 an hour (median about $28); Lebanon24: private tutors $15-45, institutes $9-15."),
    "language-school.private-hour": (12, 22, 40, "medium", "Apprentus: language tutors $19-40 (Zahle and Amioun about $19-20, Beirut $26-40)."),
    "piano-lessons.hour": (15, 35, 60, "medium", "Apprentus Beirut piano teachers EUR 12-54 an hour (median about $36); Hawa Music Academy $120 a month for 4 short lessons."),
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
    "cleaning.deep-clean-apartment": (90, 170, 280, "medium", "Beirut Clean (2026): $1.5-2.5 per m2 plus $15-20 transport, so $165-270 for 100 m2; M3allem booking example $90."),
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
    "movers.apartment-in-city": (100, 180, 400, "low", "Mover ads: $55-77 a trip, $100 with packing; a full apartment takes several trips."),
    "dentist.zirconia-crown": (220, 350, 600, "medium", "Clinic prices on WhatClinic: $235-447 (Jounieh), $402-503 (Beirut), premium clinic $1,005-1,508; PlacidWay 2026 $280-450."),
    "dentist.extraction": (25, 40, 100, "medium", "2026 guide: simple extraction $25, buried tooth $75, premium from $100; WhatClinic wisdom tooth from $50."),
    "restaurant.hummus": (3, 5, 8, "low", "Bayt Em Nazih menu: hummus $5, with meat $9."),
    "restaurant.fattoush": (3, 4.5, 8, "low", "Bayt Em Nazih menu: small fattoush $4-5."),
    "juice-ice-cream.orange-juice-small": (2.5, 4, 6, "low", "Restaurant and cafe fresh orange juice $5-6 (Nabati Lab $6); juice bars cheaper."),
    "martial-arts.month-kids": (25, 35, 55, "medium", "THE BASE academy: kids taekwondo $33/month."),
    "martial-arts.month-adult": (40, 55, 80, "medium", "THE BASE academy: adult taekwondo $55/month; gyms $60-80."),
    "stationery.ballpoint-pen": (0.2, 0.3, 0.6, "high", "BIC Cristal $0.21 (Itihad), $0.32 (Ezorder)."),
    "shoes.kids-school": (15, 35, 75, "low", "Pablosky school shoes $60-75 (brand); online kids shoes $18-80; used $5-15."),
    "party-supplies.candles-number": (0.5, 1, 2.5, "medium", "Number candles $1 regular, $0.30-0.50 on sale."),
    "nursery.half-day-month": (150, 300, 600, "low", "2026: full-day $3,500-9,000 a year in 10 instalments; half-day 60-70% of that."),
    "batteries-inverters.lead-acid-200ah": (170, 230, 290, "medium", "Tubular 200Ah $170-178 (Syscom, classifieds); gel 200Ah $220-270."),
    "real-estate.rent-commission": (300, 600, 1500, "medium", "Agents usually charge one month's rent from each side (JSK Real Estate). Typical assumes a $600 rent."),
    "clothes.mens-shirt": (10, 25, 70, "low", "Zara Lebanon shirts $50-73; local shops much cheaper."),
    "bags-accessories.handbag": (15, 45, 120, "low", "Mango Lebanon small bags $32-61, Zara $45-67; local shops cheaper, leather far more."),
    "insurance.car-all-risk-percent": (2, 3, 5, "low", "Minimum all-risk premium about $450 a year (2023 report), about 3% of a $15,000 car."),
    "water-tank-cleaning.roof-tank": (12, 20, 40, "medium", "Service ads: tank cleaning and disinfection $15 and $20."),
    "towing.in-city": (15, 25, 50, "medium", "Several 24/7 flatbed ads: $20 to any area; night and long trips more."),
    "upholsterer.sofa-3-seat": (180, 300, 600, "low", "Labour from $150 for a living room without fabric; fabric $9-12 a metre (about 8-10 m per sofa)."),
    "painter.per-m2": (2.5, 4, 7, "medium", "Several Beirut painter ads: $4 negotiable (per m2, labour)."),
    "painter.waterproof-roof-per-m2": (4, 7, 15, "low", "Damp-proofing ad $2.50 a metre (labour); roof waterproofing with material costs more."),
    "glass-aluminium.aluminium-window-per-m2": (60, 100, 200, "low", "Ready aluminium and glass doors $50 a metre on special; made-to-measure windows more."),
    "welder.iron-door": (250, 350, 850, "medium", "Iron security doors made and installed $250-400; modern designs $850."),
    "guitar-lessons.hour": (10, 25, 45, "medium", "Guitar ads $10-20; Apprentus Beirut guitar teachers EUR 16-62 an hour (median about $32)."),
    "oud-lessons.hour": (12, 25, 45, "low", "Apprentus Beirut oud teachers $18-51 an hour (median $32); a local oud ad $15."),
    "movers.truck-trip": (40, 60, 100, "medium", "Mover ads $55-77; pickup truck $50."),
    "photographer.portrait-1h": (50, 100, 200, "low", "Freelance photographer ads $75-150."),
    "curtains.per-metre": (6, 12, 25, "medium", "Curtain ads: velvet and voile $7-8 a metre, blackout $14 with free sewing and installation."),
    "curtains.roller-blind-m2": (10, 14, 30, "medium", "Ads: roll-up blackout $13 per m2 installed, bamboo $12."),
    "curtains.install-window": (0, 5, 15, "low", "Most curtain ads include installation free."),
    "tv-repair.wall-mount": (10, 20, 40, "low", "Ad: TV wall mounting $20; brackets $8-35."),
    "carpenter.kitchen-per-metre": (150, 300, 600, "low", "Cabinet ads about $90 a metre (ready-made); custom kitchens cost more."),
    "appliance-repair.visit-fee": (5, 10, 20, "medium", "Repair ads $5-20 for the visit."),
    "hardware.padlock-50mm": (4, 7, 20, "low", "Online heavy-duty padlocks $19-24; a plain 50 mm one in a hardware shop costs much less."),
    "gift-shop.photo-frame": (3, 6, 15, "medium", "Zoodmall frames $5.20 and $6.65."),
    "stationery.notebook-100": (0.6, 1.5, 8, "low", "100-sheet pad $0.55; branded 5-subject spiral $8."),
    "phone-repair.screen-iphone-11": (30, 50, 90, "low", "Replacement LCD about $40 (11 Pro, part only) plus labour."),
    "laundry.dry-clean-suit": (7, 10, 15, "medium", "Global Laundry price list (pickup service, Beirut and Metn): 2-piece suit $10."),
    "laundry.iron-shirt": (0.8, 1.5, 3, "medium", "Global Laundry price list (pickup service, Beirut and Metn): pressing a shirt $2.78; neighbourhood ironing shops less."),
    "laundry.wash-fold-kg": (1.5, 2.2, 3, "medium", "Global Laundry price list (pickup service, Beirut and Metn): 7 kg wash-and-fold bag $15 ($2.14/kg)."),
    "laundry.duvet": (8, 12, 20, "medium", "Global Laundry price list (pickup service, Beirut and Metn): duvet $10, queen $15, feather $20."),
    "tailor.hem-trousers": (3, 4, 7, "medium", "Global Laundry price list (pickup service, Beirut and Metn): trouser length $3.89."),
    "tailor.take-in": (5, 7, 12, "medium", "Global Laundry price list (pickup service, Beirut and Metn): trouser waist $6.67."),
    "tailor.zip": (3, 5, 8, "medium", "Global Laundry price list (pickup service, Beirut and Metn): new zip $5."),
    "cleaning.carpet-per-m2": (4, 8, 15, "medium", "Global Laundry pickup service $5.56/m2 (Persian $10); Beirut Clean on-site shampooing $10-15 a metre (2026)."),
    "laptop-repair.windows-reinstall": (10, 20, 30, "medium", "Options Megastore: OS installation with basic software $20."),
    "pet-grooming.small-dog": (15, 25, 45, "medium", "Pet3a2id: small dog bath $12 plus haircut $12."),
    "pet-grooming.cat-bath": (10, 13, 25, "medium", "Pet3a2id: cat bath $12."),
    "physiotherapist.session": (20, 35, 50, "medium", "Fresha (Nov 2026): $40 for 45 min (Naccache), $30 an hour (Dbayeh); physio blog $20-40."),
    "physiotherapist.home-session": (35, 55, 80, "medium", "Fresha: home physio $75 an hour (Naccache clinic); clinic sessions $30-40."),
    "optician.contact-lenses-month": (15, 30, 45, "medium", "Visique: Air Optix 2-lens monthly box $30; Acuvue Oasys 6 lenses $54."),
    "catering.buffet-person": (20, 30, 50, "medium", "Gourmet Saad: events from $25 per person; 2026 benchmark buffet $25, plated $65, wedding $95."),
    "accountant.bookkeeping-month": (100, 200, 400, "low", "2026 guide: $1,500-5,000 a year for a small business's VAT and year-end."),
    "dentist.checkup": (20, 30, 60, "medium", "2026 guide: consultation with X-rays from $20; premium clinic $50."),
    "lawyer.consultation": (50, 100, 200, "medium", "Badaro law firm: $100 remote, $150 in person, $200 urgent."),
    "language-school.group-month": (25, 50, 90, "medium", "Institut francais: 40-hour group course 55 EUR (about $30 a month, subsidised); private schools more."),
    "photographer.wedding-day": (800, 1800, 4000, "medium", "Wedding packages: $1,000-3,000 (directory), from $2,000 (Eltieff), $2,500-6,000 (Daou), often with video."),
    "videographer.wedding-day": (800, 1800, 4000, "medium", "Most wedding packages bundle photo and video: $2,000-6,000 for both."),
    "drawing-lessons.hour": (12, 25, 40, "medium", "CAPL Art Center private lessons $30/h; tutors $15-54."),
    "painting-lessons.hour": (15, 25, 45, "medium", "Painting tutors $15-54/h; CAPL $30/h."),
    "drawing-lessons.group-month": (40, 70, 100, "medium", "Kids drawing and painting class $80 a month (Byblos)."),
    "water-delivery.gallon-20l": (1.5, 2.3, 3, "medium", "Gallon ads: 7 for $15 ($2.14 each); price site 236,280 LBP ($2.64)."),
    "wedding-planner.planning-fee": (1500, 3000, 6000, "low", "Estimate site: planner $3,650-4,460 (8.2% of a wedding budget); venue coordinators from $400."),
    "wedding-planner.percent": (5, 8, 12, "low", "Estimate site: planners take about 8.2% of the budget."),
    "cake-shop.birthday-cake-kg": (20, 30, 60, "low", "Online gift shops sell 1 kg cakes for $45-60 with delivery; neighbourhood bakeries less."),
    "fast-food.crispy-chicken-sandwich": (4, 6.5, 9, "medium", "Menus (Sep 2026): $6.15 (Aal Sari3), $7.26 large (Poule D'or), $8.24 with fries (House of Bread)."),
    "juice-ice-cream.fruit-cocktail": (2.5, 4.5, 7, "medium", "Menus (Sep 2026): cocktail juice from $4 (Istiklal), $6 (Saida), $1.45-3.35 (Saida pastry shop)."),
    "cake-shop.slice": (3, 5, 8, "medium", "Menus: cake from $4 (Haret Sakher), cafe cheesecake $7.10."),
    "bakery.kaak": (0.7, 1.2, 2.5, "low", "Restaurant-bakery plain kaake $2.20; street kaak sellers less."),
    "cafe.croissant": (2.5, 3.5, 5, "medium", "Cafe menus: $3 (Jazzmin), $3.50 (House of Bread), $4 (EL&N)."),
    "juice-ice-cream.ice-cream-2-scoops": (2.5, 3.5, 6, "low", "Reviews: about $1.50 a scoop (Le Flocon); 3 flavours LBP 400,000 (Hanna Mitri)."),
    "bakery.croissant": (1, 1.8, 2.5, "low", "Frozen croissants $2.10 each (Prunelle); bakery counters about the same or less."),
    "kids-clothes.jeans": (8, 15, 40, "low", "Mango and Zara boys' jeans $26-40; local shops much cheaper."),
    "tyres.tyre-205-55-r16": (55, 95, 130, "medium", "Tires & More: Roadstone 205/55 R16 $108, Goodyear $124; Lebanon24 (Nov 2026): mid sizes $50-70, premium $80-100+."),
    "vet.dog-neuter": (80, 130, 200, "medium", "Charity rate: male dog $100, female $130 with microchip and rabies; private clinics charge more."),
    "vet.cat-spay": (40, 90, 150, "low", "Animals Lebanon: $50 spays a cat (charity cost); charity dog neutering $100-130; private clinics charge more."),
    "jewellery.making-charge-gram": (2, 4, 8, "low", "Al-Ain (June 2026): $15-35 making charge on a gold lira coin (8 g), about $2-4.40 a gram; jewellery more."),
    "event-venue.hall-evening": (600, 2000, 5000, "low", "Wedding venues $3,500-3,800 (Chabtine) to $8,500 (Pleine Nature) without catering; simple halls for smaller events less."),
    "gift-shop.printed-mug": (5, 9, 15, "medium", "Doculand: photo mug $8.80, plain mug $4.50."),
    "nursery.registration": (50, 150, 650, "low", "School registration fees $20-650 (dossier $20-50, registration $150 plus LBP 5 million)."),
    "spa-massage.hammam": (25, 40, 60, "medium", "Fresha: Beirut Spa (Achrafieh) hammam $40; 1-hour massages $40-75."),
    "electrical-supplies.breaker-16a": (1.5, 3, 6, "medium", "Wakilni electrical seller: 1-pole MCB Chint $1.75, Schneider $5.24."),
    "lighting.led-panel-60": (12, 20, 30, "low", "Wakilni lighting seller: 48W 595mm panel $22.14; unbranded panels cheaper."),
    "paint-shop.roller-set": (2, 4, 9, "medium", "Color Concept: roller with handle $4, Tiger set $8.50; Wakilni INGCO sets $3.30-3.50."),
    "gift-shop.gift-wrap": (1, 2, 5, "low", "Wakilni gift seller: wrapping service $5, paper sheets $0.50-1; many shops wrap free or for $1-2."),
    "locksmith.car-key-remote": (50, 100, 250, "low", "Remote parts $23-35 universal, $93-256 OEM-type (Wakilni); programming $50 (OLX summary)."),
    "florist.single-rose": (1.5, 2.5, 4, "low", "Enoteca: 36-rose bouquet $78 = $2.17 a rose; single stems sell a little higher."),
    "florist.table-arrangement": (27, 55, 100, "low", "Enoteca: bouquets $27-78; wine-and-flower sets $78-158."),
    "car-wash.detailing": (30, 70, 150, "low", "Detail-Wash (Jounieh): deep interior and exterior $30 flat; Clean & Furious (Beirut, mobile): VIP from $120."),
    "piano-lessons.month-4": (60, 120, 200, "medium", "Hawa Music Academy $120/month (4 x 30 min); Apprentus Beirut piano teachers EUR 12-54/hour, median about $36."),
    "guitar-lessons.month-4": (60, 110, 200, "medium", "Apprentus Beirut guitar teachers EUR 16-62/hour (median about $32); Hawa Music Academy $120/month."),
    "saxophone-lessons.hour": (15, 35, 55, "low", "Apprentus Beirut saxophone teachers EUR 12 and EUR 46 per hour."),
    "candy-shop.mixed-candy-kg": (7, 12, 28, "low", "Packaged gummies $6-12/kg (Tamina); premium Swedish pick and mix $28/kg (Fika)."),
    "locksmith.replace-cylinder": (18, 30, 60, "low", "Cylinder alone $9-12 (Wakilni); fitting adds a $10-20 visit."),
    "vet.rabies-vaccine": (15, 25, 50, "low", "2026 dog-import guide: rabies vaccination $40-80 including the vet visit; the dose alone costs less."),
    "party-supplies.birthday-decor-set": (5, 15, 30, "low", "Imported banner-and-balloon kits $18 (Ubuy, binge); single foil balloons $2, latex $0.75-1."),
    "hospital.clinic-consultation": (50, 75, 100, "medium", "Hospital clinics: AUBMC from $75, Clemenceau $70-100, Hotel-Dieu $80, Saint Joseph $60; syndicate minimum $25."),
    "travel-agency.visa-service": (20, 40, 100, "low", "VFS Beirut centre fees $22-39 (Swiss, Greek, German); agencies add their own fee for the file."),
    "pest-control.rodents": (35, 55, 100, "low", "OLX ads (search summaries): spraying $40, $60 with a yearly warranty."),
    "glass-aluminium.shower-screen": (150, 200, 400, "low", "OLX ads (search summaries): shower cabins $160-190 in Chiyah and Borj el Barajneh."),
    "phone-repair.battery-iphone-11": (20, 30, 50, "low", "OLX repair ads (search summaries): iPhone battery from $20; battery and screen $60."),
    "tv-repair.visit-fee": (5, 10, 20, "low", "OLX ads (search summaries): TV repair $10, Bchamoun repair centre $10."),
    "tv-repair.backlight": (40, 60, 100, "low", "Backlight strips $33 as a part (OLX summary); labour $20-40 on top."),
    "laptop-repair.fan-clean": (15, 25, 30, "medium", "Options Mega Store: fan cleaning and thermal paste $20-30; OLX technician $30."),
    "laptop-repair.screen-labour": (10, 20, 35, "low", "OLX: screen replaced $35-50 including the panel, so labour is about $10-25."),
    "solar-cleaning.rooftop-10": (15, 35, 100, "low", "OLX ad $15; Power724 (2026) cleaning and inspection of a home system $30-100+."),
    "appliance-store.water-heater-80l": (90, 140, 250, "low", "iHandyMan: apartment electric water heater $95; OLX electric heater $150; 80 L burner type $499 is the premium end."),
    "supermarket.water-gallon-20l": (1.5, 2.2, 3, "low", "Gallon refills: price site 236,280 LBP ($2.64); ads 7 for $15 ($2.14) delivered."),
    "mini-market.water-gallon-20l": (1.5, 2.2, 3, "low", "Gallon refills: price site 236,280 LBP ($2.64); ads 7 for $15 ($2.14) delivered."),
    "printing.bw-a4": (0.1, 0.2, 0.25, "medium", "Lebanon24 (Sep 2026): black-and-white page 15,000-20,000 LBP near university faculties."),
    "electrician.changeover-switch": (20, 40, 80, "low", "Switch $7-10.49 (Wakilni); fitting like a breaker job $30-80 (Fix It Beirut); visit $45 (M3allem)."),
    "calligraphy-lessons.hour": (10, 20, 30, "low", "Superprof Arabic calligraphy average $21/hour; Lebanese Arabic tutors $15-20 (OLX summaries)."),
    "carpenter.interior-door": (150, 250, 450, "low", "Fitting $80-220 per door (Fix It Beirut, premium); the door itself $100-250 on top."),
    "plumber.install-toilet": (25, 45, 100, "low", "Single-fixture plumbing $40-120 at Fix It Beirut (premium end); local plumbers lower."),
    "electrician.fix-short-circuit": (15, 35, 80, "low", "Fix It Beirut: single electrical repair $30-100, breaker replacement $30-80 (premium end)."),
    "tiler.replace-few-tiles": (25, 40, 80, "low", "Tiling labour $15-40 per sqm (Fix It Beirut); a few tiles is a minimum-charge visit."),
    "carpenter.visit-fee": (10, 15, 25, "low", "Fix It Beirut charges a $20 inspection, credited to the job; many carpenters quote free."),
    "glass-aluminium.visit-fee": (0, 10, 20, "low", "Fix It Beirut $20 inspection (credited); aluminium shops often measure free."),
    "catering.mezze-tray-person": (5, 9, 18, "low", "Gourmet Saad: tanjara for 4-5 people $20-35 ($4-9 a head), trays $15-25; full packages $25 a head."),
    "accountant.tax-filing-small": (100, 300, 1500, "low", "Simple yearly declaration a few hundred dollars; VAT-registered SMEs pay $1,500-5,000 a year (Voxire 2026)."),
    "batteries-inverters.install-inverter": (60, 120, 200, "low", "Power724 (2026): inverter installation and setup $80-200 labour; OLX installer ad $100."),
    "hospital.er-visit": (50, 100, 200, "low", "Expat guide: private ER visit $50-200; travel-insurance site average $150; tests and scans extra."),
    "videographer.event-half-day": (150, 300, 700, "low", "OLX shoots $100-200 (search summaries); full wedding photo and video $3,000-10,000 (This is Beirut)."),
    "hardware.silicone-tube": (2, 3, 6, "medium", "Color Concept silicone $2-3; Spinneys $2.99; Zoodmall $2.72."),
    "mechanic.front-brake-pads": (40, 70, 120, "low", "Carage (Beirut car service app): brakes from $70; local garages fit pads for less, OEM pads cost more."),
    "pest-control.bedbugs": (60, 85, 150, "medium", "Schtager: residential bed bug control $80 (guest houses $130); general spraying ads $40-60."),
    "lawyer.lease-contract": (100, 200, 400, "low", "Michel Eid Law Firm: contract drafting from $300, review from $200; many leases are drafted by agents for less."),
    "laptop-repair.diagnosis": (0, 10, 20, "low", "Options Mega Store: diagnosis with blue-screen fix $20; many shops check for free."),
    "laptop-repair.ssd-upgrade": (10, 20, 30, "low", "Options Mega Store: OS installation $20 (the SSD itself is extra)."),
    "accountant.consultation": (20, 40, 100, "low", "Upwork: Lebanese accountants $14-25 an hour (freelance); firms charge more."),
    "movers.between-regions": (180, 300, 600, "low", "2026 moving guide: Beirut 2-3 bedroom move LBP 15-30 million ($170-335); intercity adds distance."),
    "cleaning.sofa": (25, 40, 70, "medium", "Beirut Clean (2026): sofa shampooing $10-15 a seat, three-seater $30-45."),
    "batteries-inverters.diagnosis": (15, 30, 60, "low", "Power724 (2026): system inspection and diagnosis $25-60, inverter programming $25-80; local technicians less."),
    "solar-cleaning.per-panel": (1, 2, 6, "low", "OLX ad $15 for a roof (about $1.5 a panel); Power724 $30-100+ for a home system ($3-10 a panel)."),
    "solar.site-visit": (0, 0, 40, "low", "Surveys for a new system usually free; Power724 charges $25-60 to inspect an existing system."),
    "perfume-cosmetics.refill-perfume-50ml": (5, 8, 15, "medium", "Dandashi Perfumes (Tripoli): 50 ml refill $6; branded inspired lines $35 (Wakilni) are a different product."),
    "paint-shop.interior-gallon": (12, 20, 35, "medium", "Color Concept: Tivoli emulsion 5 kg $12.50, Noula latex 5 kg $21, Vernilac acrylic 3.6 L $25; premium eco paints $45-53."),
    "paint-shop.waterproofing-20kg": (45, 95, 195, "low", "Color Concept: Durocryl roof coating 9 L $50, Isoroof PU 10 L $97; cement-based products cost less."),
    "printing.business-cards-500": (15, 30, 50, "low", "OLX print shop (Jounieh): 1,000 double-sided laminated cards $49, so about $25-30 for 500."),
    "tailor.suit-made": (250, 500, 900, "low", "Makis' Tailor (Bourj Hammoud): handmade suits $545-795; neighbourhood tailors charge less, bespoke houses more."),
    "ac-repair.uninstall-split": (20, 35, 60, "low", "OLX technician ads (search summaries): removal and refitting $30-40, fitting with gas $25."),
    "carpenter.fix-door": (10, 25, 45, "low", "OLX carpenter (Achrafieh): wooden door repair from $25; door fitting $80-220 at Fix It Beirut is a bigger job."),
    "vet.consultation": (20, 35, 50, "medium", "The Vet (Achrafieh, 2026): consultations from $35, dermatology from $45; house calls from $80."),
    "upholsterer.foam-cushion": (12, 22, 35, "low", "OLX (search summary): memory foam seat cushions $20-25 ready-made; an upholsterer cutting plain foam charges similar."),
    "gas-cylinders.delivery-fee": (0, 1.4, 3, "medium", "Unigaz delivers a 10 kg refill for $19.55 against the official 1,625,000 LBP ($18.16): about $1.40 for delivery."),
    "electrical-supplies.socket": (1, 1.5, 4, "medium", "Lebanese electrical shops online (Nov 2026): basic 16A sockets $1-1.50 (ACE, LCC Cosmostar, Waked), META 2P $2, waterproof Schuko $4."),
    "phone-repair.software": (5, 10, 20, "low", "OLX repair ad (search summary): phone repair and software for iPhone, Samsung and Huawei $10."),
    "printing.spiral-binding": (1, 2, 4, "low", "OLX print shop in Chiyah (search summary): thermal and school-book binding from $1; spiral is similar."),
    "towing.per-km": (1, 1.5, 2.5, "low", "OLX Beirut flatbed ads $20-30 a trip (search summary); about $1.50/km as a proxy for a 15-20 km city trip."),
    "pet-grooming.nail-trim": (3, 5, 10, "low", "OLX Metn ad: full dog grooming $10, so a nail trim alone is less (proxy); clipper tool $6.29."),
    "appliance-repair.washer-drain-pump": (25, 40, 70, "low", "OLX Tayouneh technician: washer and fridge repair from $15 labour; pump part extra."),
    "appliance-repair.fridge-thermostat": (20, 35, 60, "low", "OLX Tayouneh technician: washer and fridge repair from $15 labour; thermostat part extra."),
    "mechanic.oil-change-labour": (0, 3, 10, "low", "Tires & More fits oil and filter bought there with no labour charge (oil $9-34, filter $5); garages fitting your own oil charge a few dollars."),
    "glass-aluminium.replace-glass-per-m2": (20, 30, 50, "medium", "Dec 2024 news after the war: uncut glass $11-19/m2 (Saida traders), Ministry cap $30/m2 in the South, Al-Manar market round $25-45/m2 (outlier $140)."),
    "shoe-repair.heel-tips": (2, 3, 6, "low", "Anadolu (Apr 2023, rate already about 97,000 LBP/$): a Saida cobbler charges $1-2 for any small repair; Beirut shops a little more."),
    "solar.install-per-panel": (8, 15, 30, "low", "power724 (Sep 2026): 5 kW + 10 kWh packages $3,500-4,000 installed; the parts alone leave about $250-700 for mounts, cables and fitting, roughly $10-30 a panel (proxy)."),
    "printing.colour-a4": (0.3, 0.75, 1.5, "low", "LAU library (search summary): A4 colour $0.30 at the student rate; street shops charge about 3x their black-and-white rate."),
    "locksmith.open-door": (15, 35, 60, "low", "Fix It Beirut: emergency lockout $30-60 by lock type and hour; independent locksmiths often less."),
    "optician.eye-exam": (0, 10, 30, "low", "Ophthalmologist visits on Vezeeta 4-5 million LBP ($45-56, Zahle and Jounieh); an optician eye test costs far less and is often free with glasses (proxy)."),
    "medical-lab.home-draw": (0, 5, 15, "low", "St Michel Laboratories (Dbayeh, Naccache, Antelias): free home sampling on request; some labs add a small visit fee."),
    "appliance-repair.fridge-gas": (25, 40, 70, "low", "BGMC Beirut: $19 inspection visit for fridges (proxy); gas refill and labour on top."),
    "tv-repair.power-board": (30, 50, 80, "low", "BGMC Beirut: $19 inspection visit for TVs (proxy); power board part and repair on top."),
    "shoe-repair.resole": (5, 10, 20, "low", "AFP (Jul 2023, Saida): bigger repairs $5-11; small fixes about $0.55 each (20 shoes a day for $11)."),
    "shoe-repair.boot-zip": (5, 10, 18, "low", "AFP (Jul 2023, Saida): repairs $5-11 (proxy, zips not named)."),
    "tyres.puncture": (2, 3, 5, "low", "Roadside Angels: roadside flat-tyre call-out $10-20, the ceiling (proxy); a plug at a tyre shop costs a few dollars."),
    "tyres.balancing-4": (8, 12, 16, "low", "Tires & More balances free when you buy new tyres (proxy); paid balancing on its own is a small charge per wheel."),
    "car-electrician.diagnosis": (0, 10, 20, "low", "Roadside Angels (members) and Tires & More check the battery free; a full electrical fault search costs more (proxy)."),
    "mechanic.diagnosis": (0, 15, 25, "low", "Tires & More: free car inspection; a garage computer scan costs more (proxy). OBD readers sell for $20-55 on OLX."),
    "jewellery.ear-piercing": (5, 12, 30, "low", "Nancy Kameh studio: titanium studs $20-25 (premium jewellery, part only); pharmacies and jewellers pierce for less."),
    "optician.single-vision-lenses": (30, 60, 150, "low", "Mazen pharmacy: ready-made reading glasses $16, the floor (proxy); prescription lenses from an optician cost more."),
    "generator.service": (40, 70, 150, "low", "Parts: Kipor 6 kW air filter $6-9, diesel fuel filter $16-25 (Lebanon Tools), oil filters $10-15 (Ghaddar), 4 L oil about $30 (TotalEnergies); labour on top."),
    "generator.repair-visit": (15, 25, 50, "low", "power724: home power-system check $25-60; BGMC: $19 inspection visit (proxy, not generator-specific)."),
    "locksmith.copy-key": (1, 2, 4, "low", "Lebanon Tools: a door cylinder with 5 keys costs $10-15, so a copied key is a couple of dollars at most (proxy ceiling)."),
    "phone-repair.charging-port": (15, 25, 40, "low", "OLX repair seller (search summary): screen and battery repairs from $20; a charging port is a similar small job (proxy)."),
    "water-tank-cleaning.building-underground": (80, 150, 300, "low", "OLX ad: household tank cleaning and disinfection $15, the floor (proxy); building tanks are much larger."),
    "photographer.passport-photos": (3, 5, 8, "low", "OLX Nabatieh photographer: basic photos $5 negotiable (proxy)."),
    "car-electrician.alternator": (40, 70, 120, "low", "Partsouq (ships to Lebanon): new Toyota alternator $71-80, part only; rebuilding the old one costs less."),
    "upholsterer.dining-chair": (12, 20, 35, "low", "Warde: upholstery fabric $12-42 (per metre assumed), about half a metre per chair; foam and labour extra (parts only)."),
    "mechanic.timing-belt": (60, 100, 180, "low", "Partsouq (ships to Lebanon): timing belt $32-39, tensioner $32, idler $59, parts only; labour 2-4 hours on top."),
    "travel-agency.ticket-fee": (10, 25, 45, "low", "Airlines' own counters: Air France Lebanon 40 EUR (about $45) per ticket by phone or agency, Qatar Airways offices from $25; agencies set their own fee, usually lower (proxy ceiling)."),
    "welder.window-grille-per-m2": (40, 70, 120, "low", "OLX and Dubizzle: iron doors made and fitted $250-400 each, about 2 m2, so $125-200 per m2 for door work; window grilles are lighter (proxy)."),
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


# Educated guesses for jobs with no price of their own, worked out from
# sister jobs' real prices. Written as basis 'derived', confidence 'low'.
DERIVED = {
    'plumber.install-toilet': (25, 40, 80, 'Derived (no direct price found): About 1-2 hours of plumber labour; plumber visit $15, leak repair $40. 2026 wages: skilled tradesmen about $35-60 a day.', ['plumber.fix-leaking-pipe', 'plumber.replace-mixer-tap', 'plumber.unblock-sink', 'plumber.visit-fee', 'plumber.water-heater-element']),
    'electrician.changeover-switch': (20, 35, 70, 'Derived (no direct price found): Labour; between socket install ($15) and board work ($120).', ['electrician.distribution-board', 'electrician.install-ceiling-light', 'electrician.install-socket', 'electrician.visit-fee']),
    'electrician.fix-short-circuit': (15, 25, 60, 'Derived (no direct price found): Visit $15 plus fault finding.', ['electrician.distribution-board', 'electrician.install-ceiling-light', 'electrician.install-socket', 'electrician.visit-fee']),
    'carpenter.visit-fee': (10, 15, 25, "Derived (no direct price found): Same as other trades' visit fee ($10-20).", ['carpenter.assemble-wardrobe', 'carpenter.kitchen-per-metre']),
    'carpenter.fix-door': (10, 20, 40, 'Derived (no direct price found): Short job; flat-pack assembly $25-80.', ['carpenter.assemble-wardrobe', 'carpenter.kitchen-per-metre']),
    'carpenter.interior-door': (150, 250, 450, 'Derived (no direct price found): Door plus installation; premium company charges $80-220 for installation alone.', ['carpenter.assemble-wardrobe', 'carpenter.kitchen-per-metre']),
    'ac-repair.uninstall-split': (20, 35, 60, 'Derived (no direct price found): About 40% of installation labour ($90).', ['ac-repair.install-split', 'ac-repair.refill-gas', 'ac-repair.service-split', 'ac-repair.visit-fee']),
    'appliance-repair.washer-drain-pump': (25, 40, 70, 'Derived (no direct price found): Visit $10 plus a $15-30 pump and labour.', ['appliance-repair.visit-fee']),
    'appliance-repair.fridge-gas': (25, 40, 70, 'Derived (no direct price found): Smaller charge than a split AC refill ($70).', ['appliance-repair.visit-fee']),
    'appliance-repair.fridge-thermostat': (20, 35, 60, 'Derived (no direct price found): Visit $10 plus part and labour.', ['appliance-repair.visit-fee']),
    'locksmith.open-door': (15, 30, 60, 'Derived (no direct price found): Trade visit $15-20 plus skill and urgency.', []),
    'locksmith.replace-cylinder': (20, 35, 70, 'Derived (no direct price found): Cylinder $10-30 plus a short visit.', []),
    'locksmith.copy-key': (1, 2, 4, 'Derived (no direct price found): Key cutting at a key shop.', []),
    'locksmith.car-key-remote': (50, 100, 180, 'Derived (no direct price found): Remote plus programming.', []),
    'cleaning.sofa': (20, 35, 60, 'Derived (no direct price found): Cleaner $7/hour; carpet cleaning $5.50/m2.', ['cleaning.carpet-per-m2', 'cleaning.deep-clean-apartment', 'cleaning.hourly']),
    'pest-control.rodents': (40, 60, 100, 'Derived (no direct price found): Insect spraying $35-60; rodents need baits and a return visit.', ['pest-control.cockroach-apartment']),
    'pest-control.bedbugs': (60, 90, 150, 'Derived (no direct price found): Two treatments; insect spraying $35-60 each.', ['pest-control.cockroach-apartment']),
    'water-tank-cleaning.building-underground': (80, 150, 300, 'Derived (no direct price found): Roof tank $15-20; underground building tanks are many times larger.', ['water-tank-cleaning.roof-tank']),
    'glass-aluminium.visit-fee': (5, 10, 20, "Derived (no direct price found): Same as other trades' visit fee.", ['glass-aluminium.aluminium-window-per-m2']),
    'glass-aluminium.replace-glass-per-m2': (20, 35, 60, 'Derived (no direct price found): Glass only; aluminium window with glass about $100/m2.', ['glass-aluminium.aluminium-window-per-m2']),
    'glass-aluminium.shower-screen': (150, 230, 400, 'Derived (no direct price found): Tempered glass screen installed.', ['glass-aluminium.aluminium-window-per-m2']),
    'tiler.replace-few-tiles': (25, 40, 80, 'Derived (no direct price found): Minimum job; tiling labour $12/m2.', ['tiler.floor-per-m2', 'tiler.wall-per-m2']),
    'welder.window-grille-per-m2': (35, 55, 90, 'Derived (no direct price found): Iron doors $250-400 made and installed; grilles use less steel.', ['welder.iron-door']),
    'welder.small-repair': (10, 20, 40, 'Studied estimate (no Lebanese price found): 30-60 min of a welder (skilled day rate $35-60) plus call-out, like the $10-20 visit fees of other trades; doors and grilles $250-400 made new.', ['welder.iron-door', 'welder.window-grille-per-m2', 'ac-repair.visit-fee']),
    'upholsterer.dining-chair': (12, 20, 35, 'Derived (no direct price found): Share of a sofa job ($300 with fabric).', ['upholsterer.sofa-3-seat']),
    'upholsterer.foam-cushion': (12, 20, 35, 'Derived (no direct price found): Foam plus cover.', ['upholsterer.sofa-3-seat']),
    'batteries-inverters.install-inverter': (40, 70, 120, 'Derived (no direct price found): Half to one day of an electrician.', ['batteries-inverters.lead-acid-200ah', 'batteries-inverters.lithium-5kwh']),
    'laptop-repair.screen-labour': (10, 20, 35, 'Derived (no direct price found): Labour only; Windows install $20 at a shop.', ['laptop-repair.windows-reinstall']),
    'laptop-repair.fan-clean': (10, 15, 25, 'Derived (no direct price found): Similar to an OS install ($20).', ['laptop-repair.windows-reinstall']),
    'laptop-repair.ssd-upgrade': (8, 12, 20, 'Derived (no direct price found): Labour only, includes cloning.', ['laptop-repair.windows-reinstall']),
    'phone-repair.battery-iphone-11': (20, 30, 50, 'Derived (no direct price found): Battery part $10-25 plus labour; screen about $50.', ['phone-repair.screen-iphone-11']),
    'phone-repair.charging-port': (15, 25, 40, 'Derived (no direct price found): Part plus labour.', ['phone-repair.screen-iphone-11']),
    'phone-repair.software': (5, 10, 20, 'Derived (no direct price found): Short job.', ['phone-repair.screen-iphone-11']),
    'tv-repair.backlight': (40, 60, 100, "Derived (no direct price found): Strips plus a few hours' work.", ['tv-repair.wall-mount']),
    'tv-repair.power-board': (30, 50, 80, 'Derived (no direct price found): Board plus labour.', ['tv-repair.wall-mount']),
    'spa-massage.hammam': (20, 35, 60, 'Derived (no direct price found): Below a 1-hour massage ($40-75).', ['spa-massage.facial', 'spa-massage.massage-60']),
    'mechanic.front-brake-pads': (40, 60, 110, 'Derived (no direct price found): Pads $15-55 plus about $15 labour.', []),
    'mechanic.timing-belt': (60, 100, 180, "Derived (no direct price found): Kit plus several hours' labour.", []),
    'car-wash.detailing': (40, 60, 120, 'Derived (no direct price found): Several times a full wash ($10).', ['car-wash.exterior', 'car-wash.full']),
    'tyres.alignment': (10, 20, 35, 'Studied estimate (no Lebanese price found): a 20-40 min machine job; Round One, Tires & More and 4 Wheel offer it but post no price; in the UAE shops charge AED 50-150 (about $14-41); balancing 4 wheels $8-16 here.', ['tyres.balancing-4', 'tyres.tyre-205-55-r16']),
    'tailor.suit-made': (250, 450, 900, 'Derived (no direct price found): Alterations are cheap (hem $4, waist $7); a made suit includes fabric.', ['tailor.hem-trousers', 'tailor.take-in', 'tailor.zip']),
    'shoe-repair.resole': (10, 15, 25, 'Derived (no direct price found): Similar to tailoring prices.', []),
    'shoe-repair.boot-zip': (6, 10, 18, 'Derived (no direct price found): Clothing zip $5; boots are harder.', []),
    'videographer.event-half-day': (150, 300, 600, 'Derived (no direct price found): Wedding photo and video packages $2,000-6,000 for a full day.', ['videographer.wedding-day']),
    'pet-grooming.nail-trim': (3, 5, 10, 'Derived (no direct price found): Bath $12 at a groomer.', ['pet-grooming.cat-bath', 'pet-grooming.small-dog']),
    'optician.single-vision-lenses': (30, 60, 150, 'Derived (no direct price found): Reading glasses $55-65 complete; branded lenses more.', ['optician.contact-lenses-month']),
    'medical-lab.home-draw': (5, 10, 20, 'Derived (no direct price found): Lab tests $4-25 each.', ['medical-lab.cbc', 'medical-lab.hba1c', 'medical-lab.lipid-profile', 'medical-lab.vitamin-d']),
    'vet.consultation': (15, 25, 40, 'Derived (no direct price found): Doctor consultations $25-50; vets slightly lower.', ['vet.cat-spay', 'vet.dog-neuter']),
    'vet.rabies-vaccine': (10, 20, 30, 'Derived (no direct price found): Included in the $100-130 charity sterilisation packages.', ['vet.cat-spay', 'vet.dog-neuter']),
    'lawyer.lease-contract': (75, 150, 300, 'Derived (no direct price found): Consultation $100-150.', ['lawyer.consultation']),
    'accountant.consultation': (30, 60, 120, 'Derived (no direct price found): Similar to a lawyer consultation.', ['accountant.bookkeeping-month']),
    'accountant.tax-filing-small': (100, 250, 500, 'Derived (no direct price found): Small business VAT and year-end $1,500-5,000 a year.', ['accountant.bookkeeping-month']),
    'saxophone-lessons.hour': (20, 30, 50, 'Derived (no direct price found): Piano $34-70, guitar $10-20 an hour.', []),
    'piano-lessons.month-4': (80, 120, 200, 'Derived (no direct price found): Four lessons; piano hour $34-70.', ['piano-lessons.hour']),
    'guitar-lessons.month-4': (50, 70, 120, 'Derived (no direct price found): Four lessons; guitar $10-20 each.', ['guitar-lessons.hour']),
    'calligraphy-lessons.hour': (10, 20, 30, 'Derived (no direct price found): Drawing lessons $15-30 an hour.', []),
    'catering.mezze-tray-person': (8, 12, 20, 'Derived (no direct price found): Buffet from $25 per person.', ['catering.buffet-person']),
    'perfume-cosmetics.refill-perfume-50ml': (5, 8, 15, 'Derived (no direct price found): Perfume oils $9-10.', ['perfume-cosmetics.lipstick', 'perfume-cosmetics.sunscreen-50ml']),
    'appliance-store.water-heater-80l': (100, 140, 220, 'Derived (no direct price found): Appliance prices: 7 kg washer $300; local water heaters cheaper.', ['appliance-store.fridge-400l', 'appliance-store.split-ac-12000', 'appliance-store.washer-7kg']),
    'paint-shop.interior-gallon': (12, 20, 35, 'Derived (no direct price found): Painter labour $4/m2.', []),
    'lighting.led-panel-60': (10, 16, 28, 'Derived (no direct price found): LED bulbs $2.50; rechargeable lamp $14.', ['lighting.led-strip-5m', 'lighting.rechargeable-lamp']),
    'florist.single-rose': (1, 2.5, 4, 'Derived (no direct price found): A dozen roses about $40.', ['florist.bouquet-12-roses']),
    'florist.table-arrangement': (30, 50, 90, 'Derived (no direct price found): Bouquets $41-78.', ['florist.bouquet-12-roses']),
    'party-supplies.birthday-decor-set': (5, 12, 25, 'Derived (no direct price found): Ads: letter sets $6, balloon sets $13-18.', ['party-supplies.candles-number', 'party-supplies.helium-balloon']),
    'generator.service': (40, 70, 150, 'Derived (no direct price found): Oil and filters plus half a day.', ['generator.fixed-fee-5a', 'generator.kwh-tariff']),
    'generator.repair-visit': (15, 25, 50, 'Derived (no direct price found): Trade visit fees $10-20.', ['generator.fixed-fee-5a', 'generator.kwh-tariff']),
    'movers.between-regions': (180, 300, 600, 'Derived (no direct price found): City move $180; trips $55-77.', ['movers.apartment-in-city', 'movers.truck-trip']),
    'travel-agency.visa-service': (20, 40, 100, 'Derived (no direct price found): Service fee on top of the visa.', []),
    'hospital.er-visit': (40, 80, 150, 'Derived (no direct price found): Specialist consultation $35-50; ER adds tests.', []),
    'hospital.clinic-consultation': (40, 60, 100, 'Derived (no direct price found): Specialists $35-50 (NSSF rate $36); hospital clinics more.', []),
    'solar.site-visit': (0, 0, 20, 'Derived (no direct price found): Installers usually visit free when quoting a $6,500 system.', ['solar.system-5kw']),
    'solar.install-per-panel': (8, 12, 20, 'Derived (no direct price found): Labour share of a full system; panels $135-265 each.', ['solar.system-5kw']),
    'batteries-inverters.diagnosis': (10, 15, 25, 'Derived (no direct price found): Same as trade visit fees ($10-20).', ['batteries-inverters.lead-acid-200ah', 'batteries-inverters.lithium-5kwh']),
    'solar-cleaning.per-panel': (0.5, 1, 2, 'Derived (no direct price found): Ministry of Environment: maintenance about $25 per kWp a year.', []),
    'solar-cleaning.rooftop-10': (10, 15, 25, 'Derived (no direct price found): Ten panels; similar to a roof tank cleaning ($15-20).', []),
    'laptop-repair.diagnosis': (0, 5, 10, 'Derived (no direct price found): Often free if the shop does the repair; OS install $20.', ['laptop-repair.windows-reinstall']),
    'tv-repair.visit-fee': (5, 10, 20, 'Derived (no direct price found): Same as appliance visit fees ($5-20).', ['tv-repair.wall-mount']),
    'mechanic.diagnosis': (10, 15, 25, "Derived (no direct price found): Like other trades' visit fees; OBD scanners cost shops $10-90.", []),
    'mechanic.oil-change-labour': (3, 5, 10, 'Derived (no direct price found): Often free when the oil is bought; oil 4 L $26-39.', []),
    'car-electrician.diagnosis': (5, 10, 20, 'Derived (no direct price found): Computer scan; scanners cost $10-90.', ['car-electrician.battery-70ah']),
    'car-electrician.alternator': (40, 70, 120, 'Derived (no direct price found): Rebuild with parts; car battery $100.', ['car-electrician.battery-70ah']),
    'car-electrician.ac-gas': (20, 35, 60, 'Studied estimate (no post-2023 Lebanese price): a Zalka garage listed $40 (deal $20) in early 2023; a car takes 0.4-0.8 kg of gas against 1-2 kg for a split unit (refill $40-120 here); Bahrain shops charge about $27-45.', ['ac-repair.refill-gas', 'car-electrician.battery-70ah']),
    'tyres.puncture': (2, 3, 5, 'Derived (no direct price found): Short job at a tyre shop.', ['tyres.tyre-205-55-r16']),
    'tyres.balancing-4': (8, 12, 16, 'Derived (no direct price found): Often free with new tyres (Tires & More).', ['tyres.tyre-205-55-r16']),
    'towing.per-km': (1, 1.5, 2.5, 'Derived (no direct price found): Flatbed in the city $20-25.', ['towing.in-city']),
    'jewellery.ear-piercing': (5, 12, 30, 'Derived (no direct price found): Small salon or jeweller job, studs often included; older directory prices excluded as pre-2023.', []),
    'shoe-repair.heel-tips': (2, 4, 6, 'Derived (no direct price found): Small job; tailoring hem $4.', []),
    'photographer.passport-photos': (3, 5, 8, 'Derived (no direct price found): Online services $6-15; studios take them while you wait.', ['photographer.portrait-1h', 'photographer.wedding-day']),
    'printing.bw-a4': (0.05, 0.07, 0.15, 'Derived (no direct price found): A4 paper $3.65-7 a ream ($0.01 a sheet) plus toner and margin.', []),
    'printing.colour-a4': (0.4, 0.75, 1.5, 'Derived (no direct price found): About 3-5 times a black-and-white page ($0.17-0.22, Lebanon24 Sep 2026).', ['printing.bw-a4']),
    'printing.spiral-binding': (1, 2, 4, 'Derived (no direct price found): Small job at a print shop.', []),
    'printing.business-cards-500': (15, 25, 45, 'Derived (no direct price found): Photo mug $8.80 at the same kind of print shop; designers $5-8 a design.', []),
    'optician.eye-exam': (0, 10, 30, 'Derived (no direct price found): Often free when buying glasses; doctor consultations $25-50.', ['optician.contact-lenses-month']),
    'candy-shop.mixed-candy-kg': (8, 12, 20, 'Derived (no direct price found): Below nuts ($22/kg) and baklava ($18-40/kg).', []),
    'supermarket.water-gallon-20l': (1, 1.8, 2.5, 'Derived (no direct price found): Delivered gallons $2.14-2.64.', ['supermarket.beef-kg', 'supermarket.chicken-kg', 'supermarket.eggs-12', 'supermarket.milk-1l', 'supermarket.mixed-nuts-kg', 'supermarket.potatoes-kg', 'supermarket.tomatoes-kg']),
    'mini-market.water-gallon-20l': (1, 1.8, 2.5, 'Derived (no direct price found): Delivered gallons $2.14-2.64.', ['mini-market.eggs-12', 'mini-market.milk-1l']),
    'hardware.silicone-tube': (2, 3, 5, 'Derived (no direct price found): Neutral silicone online $2.72.', ['hardware.padlock-50mm']),
    'electrical-supplies.socket': (1, 2, 4, 'Derived (no direct price found): LED bulb $1.50-3; power strip $3.', ['electrical-supplies.led-bulb-12w']),
    'electrical-supplies.breaker-16a': (2, 4, 7, 'Derived (no direct price found): Similar to sockets; smart breaker modules $6.', ['electrical-supplies.led-bulb-12w']),
    'paint-shop.waterproofing-20kg': (30, 45, 75, 'Derived (no direct price found): Damp-proofing labour $2.50/m; paint gallon $20.', []),
    'paint-shop.roller-set': (3, 5, 10, 'Derived (no direct price found): Brush sets $12; pump roller $13.', []),
    'gift-shop.gift-wrap': (1, 2, 4, 'Derived (no direct price found): Craft paper roll 1 kg $4.', ['gift-shop.photo-frame', 'gift-shop.printed-mug']),
    'gas-cylinders.delivery-fee': (0, 1, 2, 'Derived (no direct price found): Official cylinder LBP 1,625,000 ($18.16); delivery usually free or small.', ['gas-cylinders.cylinder-10kg']),
    'travel-agency.ticket-fee': (5, 10, 25, 'Derived (no direct price found): Service fee on top of the fare.', []),
}


def money(value: float) -> str:
    return f"{round(value, 2):g}"


# Words in a decision note that mean the price is indirect: a premium firm,
# a starting price, a part without labour, a scaled or summarised figure.
INDIRECT_WORDS = ("premium", "from $", "starting", "part only", "parts", "proxy",
                  "scaled", "summary", "sample", "free")


def mark_for_review(rows: list[dict], evidence: dict) -> None:
    """Fill the "review" column so the founder knows what to look at.

    "left"            the job has no real price yet (a derived estimate).
    "check: <reason>" real prices exist but are thin, so double-check them:
                      one source, only classified-ad summaries, or an
                      indirect price. Only low-confidence jobs are flagged.
    ""                solid enough (several sources or medium/high confidence).
    """
    for row in rows:
        job = row["job_slug"]
        review = ""
        if job in DERIVED and job not in DECISIONS:
            review = "left"
        elif job in DECISIONS and DECISIONS[job][3] == "low":
            found = evidence.get(job, [])
            note = DECISIONS[job][4].lower()
            reasons = []
            if len(found) <= 1:
                reasons.append("one source")
            if found and all(e["kind"] == "classified" for e in found):
                reasons.append("only ad summaries")
            if any(word in note for word in INDIRECT_WORDS):
                reasons.append("indirect price")
            if reasons:
                review = "check: " + ", ".join(reasons)
        row["review"] = review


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
        if job in DECISIONS:
            low, typical, high, confidence, note = DECISIONS[job]
            kind, sisters = "evidence", [job]
        elif job in DERIVED:
            # No price of its own: worked out from sister jobs' real prices.
            # Always low confidence, and marked "derived", never "evidence".
            low, typical, high, note, sisters = DERIVED[job]
            confidence, kind = "low", "derived"
        else:
            continue
        if job in OFFICIAL or region == "beirut":
            factor = 1.0
        elif job in REGION_FACTORS:
            factor = REGION_FACTORS[job][REGIONS.index(region) - 1]
        elif row["basis"] in ("evidence-regional", "derived-regional"):
            # Already updated by an earlier run: reuse the factor written
            # in the note, so running the script twice changes nothing.
            factor = float(row["notes"].rsplit("Region factor x", 1)[1].rstrip("."))
        else:
            # Keep the factor the earlier estimate used for this region.
            old_typical = beirut_old[job] or 1.0
            factor = round(float(row["typical"]) / old_typical, 3)
        urls = []
        for sister in sisters:
            for e in evidence.get(sister, []):
                if e["source_url"] not in urls:
                    urls.append(e["source_url"])
        row.update(
            low=money(low * factor),
            typical=money(typical * factor),
            high=money(high * factor),
            confidence=confidence,
            basis=kind if region == "beirut" or job in OFFICIAL else f"{kind}-regional",
            notes=note if region == "beirut" or job in OFFICIAL else f"{note} Region factor x{factor:g}.",
            sources=" ".join(urls[:4]),
        )
        changed += 1

    mark_for_review(rows, evidence)
    if "review" not in fields:
        fields.append("review")
    with ESTIMATES.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=fields)
        writer.writeheader()
        writer.writerows(rows)
    print(f"{len(DECISIONS)} jobs decided from evidence, {len(DERIVED)} derived, {changed} rows updated")


if __name__ == "__main__":
    main()
