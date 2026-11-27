# Price estimates: what the founder does

Claude researched what the web has (`evidence_2026-11.csv`). The rest of the prices are only in private chats, so they need you. Do these in order. Each step makes the sheet more accurate. Paste results into the chat with Claude, and Claude adds them to the evidence file and the sheet. Only send prices from mid-2023 onward (after the pound settled at about 89,500); older ones are kept out in `evidence_excluded_before_2023h2.csv`.

## 1. Read OLX by hand (about 30 minutes, any time)

OLX blocks automated reading, but reading it yourself is fine. Open olx.com.lb and search for:

`سنكري` · `كهربجي` · `صيانة مكيفات` · `تنظيف خزانات` · `رش مبيدات` · `نقل اثاث` · `تنظيف منازل` · `دهان` · `بلاط` · `حداد` · `المنيوم` · `تنجيد` · `ونش` · `دروس خصوصية` · `تعليم سواقة` · `تصوير اعراس`

For every **service** ad that states a price, copy one line and paste the lines to Claude:

```
what the service is | town | price as written | link
```

Example: `cleaning a roof water tank | Jounieh | 25$ | https://www.olx.com.lb/ad/...`

## 2. Ask family and friends outside Beirut (one message each)

The North, South and Bekaa have almost no data online. Ask one person in each region what they last paid for:

1. A man's haircut
2. A manousheh zaatar
3. A chicken shawarma sandwich
4. A plumber or electrician coming to the house (the visit)
5. A private lesson hour (any subject)

Paste the answers to Claude with the town.

## 3. The WhatsApp survey, wave 1 (one weekend)

From `docs/FAIR_PRICE.md`, section 6.3. These 12 jobs are the most important to get right:

- `plumber.visit-fee`
- `plumber.unblock-sink`
- `plumber.water-heater-element`
- `electrician.visit-fee`
- `electrician.changeover-switch`
- `electrician.fix-short-circuit`
- `ac-repair.service-split`
- `ac-repair.refill-gas`
- `appliance-repair.fridge-gas`
- `batteries-inverters.lithium-5kwh`
- `solar-cleaning.rooftop-10`
- `generator.flat-5a-month`

**How to do it:**
- Ask like a normal customer, for example: "How much to unblock a kitchen sink in Hamra?"
- Don't mention Haddak in the same chat.
- Aim for about 12 providers per region, found on OLX, Instagram, or the listings already in Haddak.
- Write each answer as one line in a copy of `price_survey_template.csv`. Keep it in a private Google Sheet, not in the repository, because it holds business names.

## 4. Approve the sheet (only the Beirut rows)

Open `price_estimates_2026-11.csv` and filter `region = beirut`. That is 342 rows, not 1,710: the other regions follow the Beirut row.

1. **First, the rows with `basis = evidence` and an empty `review`.** These are real prices with links. Glance at them and write `yes` in `approved`. Then do the `review = check: ...` rows (see below), which deserve a closer look.
2. **Then `basis = derived`.** Educated guesses worked out from sister jobs; the note says how. Check they feel right.
3. **Then the rest.** Write `yes` if the number looks right. Otherwise write your own typical price (for example `20`).
4. **Skip anything you don't know.** It stays an estimate and is never shown to users as survey data.

## Review marks in the sheet (updated 2026-11-27 night)

The sheet has a `review` column. Filter `region = beirut` and sort by it:

- `left` (3 jobs): no real price found on the web; the number is a derived estimate. These need the survey (step 3), OLX read by hand (step 1) or prices from providers.
- `check: ...` (129 jobs): backed by real prices, but thinly. The reason says why: `one source`, `only ad summaries` (OLX/Dubizzle as seen in search results), or `indirect price` (a premium firm, a "from $" price, a part or a visit fee without the job itself, a free offer, or a proxy such as a doctor's fee used as the ceiling for an optician's eye test). Glance at the note and sources; correct the typical price if it feels wrong. The ones added last (parts prices and proxies, and the travel agency fee and window grilles, which use airline counter fees and iron-door ads) are the weakest: for those, the typical price is still mostly an estimate with a real anchor next to it.
- empty (210 jobs): several sources or medium/high confidence. Approve these first.

### Left: still estimates (low / typical / high, USD)

| Job | Estimate |
|---|---|
| `car-electrician.ac-gas` | 20/35/60 |
| `tyres.alignment` | 10/20/35 |
| `welder.small-repair` | 10/20/40 |

### Check: real but thin (low / typical / high, USD)

| Job | Price | Why |
|---|---|---|
| `ac-repair.install-split` | 50/90/200 | indirect price |
| `ac-repair.refill-gas` | 40/70/120 | one source, indirect price |
| `ac-repair.uninstall-split` | 20/35/60 | one source, only ad summaries |
| `ac-repair.visit-fee` | 10/15/25 | one source, indirect price |
| `accountant.bookkeeping-month` | 100/200/400 | one source |
| `accountant.consultation` | 20/40/100 | one source, indirect price |
| `accountant.tax-filing-small` | 100/300/1500 | one source |
| `appliance-repair.fridge-gas` | 25/40/70 | one source, indirect price |
| `appliance-repair.fridge-thermostat` | 20/35/60 | one source, only ad summaries, indirect price |
| `appliance-repair.washer-drain-pump` | 25/40/70 | one source, only ad summaries, indirect price |
| `appliance-store.water-heater-80l` | 90/140/250 | indirect price |
| `arabic-sweets.baklava-kg` | 18/26/38 | one source, indirect price |
| `arabic-sweets.knefeh` | 2/3/4.5 | one source, indirect price |
| `bakery.croissant` | 1/1.8/2.5 | one source |
| `bakery.kaak` | 0.7/1.2/2.5 | one source |
| `barber.kids-haircut` | 6/9/13 | one source |
| `batteries-inverters.diagnosis` | 15/30/60 | one source |
| `batteries-inverters.lithium-5kwh` | 700/900/1200 | one source |
| `cake-shop.birthday-cake-kg` | 20/30/60 | one source |
| `candy-shop.mixed-candy-kg` | 7/12/28 | indirect price |
| `car-electrician.alternator` | 40/70/120 | one source, indirect price |
| `car-electrician.diagnosis` | 0/10/20 | indirect price |
| `car-parts.front-pads-part` | 15/30/60 | only ad summaries |
| `car-wash.detailing` | 30/70/150 | indirect price |
| `carpenter.assemble-wardrobe` | 25/50/90 | one source, indirect price |
| `carpenter.fix-door` | 10/25/45 | one source, only ad summaries, indirect price |
| `carpenter.interior-door` | 150/250/450 | indirect price |
| `carpenter.kitchen-per-metre` | 150/300/600 | one source, only ad summaries |
| `carpenter.visit-fee` | 10/15/25 | one source, indirect price |
| `clothes.basic-tshirt` | 5/10/20 | one source |
| `clothes.mens-shirt` | 10/25/70 | one source |
| `curtains.install-window` | 0/5/15 | one source, only ad summaries, indirect price |
| `dentist.cleaning` | 30/45/70 | one source, indirect price |
| `dentist.filling` | 20/45/90 | indirect price |
| `dentist.root-canal-molar` | 100/150/300 | one source |
| `dermatologist.consultation` | 35/50/70 | one source |
| `electrician.distribution-board` | 60/120/300 | one source, indirect price |
| `electrician.fix-short-circuit` | 15/35/80 | indirect price |
| `electrician.install-ceiling-light` | 10/25/60 | one source, indirect price |
| `electrician.install-socket` | 5/15/40 | indirect price |
| `electrician.visit-fee` | 10/15/25 | one source, indirect price |
| `fast-food.pizza-medium` | 6/9/14 | one source |
| `florist.bouquet-12-roses` | 25/40/75 | one source, indirect price |
| `florist.single-rose` | 1.5/2.5/4 | one source |
| `furniture.double-bed` | 150/300/600 | only ad summaries |
| `generator.repair-visit` | 15/25/50 | indirect price |
| `generator.service` | 40/70/150 | indirect price |
| `gift-shop.gift-wrap` | 1/2/5 | one source, indirect price |
| `glass-aluminium.aluminium-window-per-m2` | 60/100/200 | one source, only ad summaries |
| `glass-aluminium.shower-screen` | 150/200/400 | only ad summaries |
| `glass-aluminium.visit-fee` | 0/10/20 | one source, indirect price |
| `hair-salon.root-colour` | 20/35/60 | indirect price |
| `hardware.padlock-50mm` | 4/7/20 | one source |
| `insurance.car-all-risk-percent` | 2/3/5 | one source, indirect price |
| `jewellery.ear-piercing` | 5/12/30 | one source, indirect price |
| `jewellery.making-charge-gram` | 2/4/8 | one source |
| `kids-clothes.pyjamas` | 8/15/35 | one source |
| `kids-clothes.tshirt` | 4/8/25 | one source |
| `laptop-repair.diagnosis` | 0/10/20 | one source, indirect price |
| `laptop-repair.ssd-upgrade` | 10/20/30 | one source |
| `lawyer.lease-contract` | 100/200/400 | one source, indirect price |
| `lighting.led-panel-60` | 12/20/30 | one source |
| `locksmith.car-key-remote` | 50/100/250 | indirect price |
| `locksmith.copy-key` | 1/2/4 | one source, indirect price |
| `locksmith.open-door` | 15/35/60 | one source |
| `mechanic.diagnosis` | 0/15/25 | one source, indirect price |
| `mechanic.front-brake-pads` | 40/70/120 | one source, indirect price |
| `mechanic.oil-change-labour` | 0/3/10 | one source |
| `mechanic.timing-belt` | 60/100/180 | indirect price |
| `medical-lab.home-draw` | 0/5/15 | one source, indirect price |
| `movers.apartment-in-city` | 100/180/400 | one source, only ad summaries |
| `movers.between-regions` | 180/300/600 | one source |
| `nail-salon.acrylic-set` | 30/40/60 | one source |
| `nursery.half-day-month` | 150/300/600 | one source |
| `nursery.registration` | 50/150/650 | one source |
| `optician.eye-exam` | 0/10/30 | indirect price |
| `optician.single-vision-lenses` | 30/60/150 | one source, indirect price |
| `painter.waterproof-roof-per-m2` | 4/7/15 | one source, only ad summaries |
| `party-supplies.helium-balloon` | 1.5/2/4 | one source, only ad summaries |
| `pediatrician.consultation` | 30/45/60 | one source |
| `personal-trainer.month-12` | 200/360/500 | one source |
| `pet-grooming.nail-trim` | 3/5/10 | indirect price |
| `phone-repair.battery-iphone-11` | 20/30/50 | only ad summaries, indirect price |
| `phone-repair.charging-port` | 15/25/40 | one source, only ad summaries, indirect price |
| `phone-repair.screen-iphone-11` | 30/50/90 | one source, only ad summaries, indirect price |
| `phone-repair.software` | 5/10/20 | one source, only ad summaries, indirect price |
| `photographer.passport-photos` | 3/5/8 | one source, only ad summaries, indirect price |
| `photographer.portrait-1h` | 50/100/200 | one source, only ad summaries, indirect price |
| `physics-tutoring.hour-official-exams` | 15/25/45 | one source |
| `plumber.fix-leaking-pipe` | 20/40/100 | one source, indirect price |
| `plumber.install-toilet` | 25/45/100 | one source, indirect price |
| `plumber.replace-mixer-tap` | 10/20/45 | one source, indirect price |
| `plumber.unblock-sink` | 15/30/80 | indirect price |
| `plumber.visit-fee` | 10/15/25 | one source, indirect price |
| `plumber.water-heater-element` | 15/30/60 | one source, indirect price |
| `printing.business-cards-500` | 15/30/50 | one source, only ad summaries |
| `printing.colour-a4` | 0.3/0.75/1.5 | one source, indirect price |
| `printing.spiral-binding` | 1/2/4 | one source, only ad summaries, indirect price |
| `restaurant.fattoush` | 3/4.5/8 | one source |
| `restaurant.hummus` | 3/5/8 | one source |
| `roastery.mixed-nuts-kg` | 12/22/35 | one source, indirect price |
| `shoe-repair.boot-zip` | 5/10/18 | one source, indirect price |
| `shoe-repair.heel-tips` | 2/3/6 | one source |
| `shoes.kids-school` | 15/35/75 | one source |
| `shoes.mens-leather` | 50/90/150 | one source |
| `solar.install-per-panel` | 8/15/30 | one source, indirect price |
| `solar.site-visit` | 0/0/40 | one source, indirect price |
| `stationery.notebook-100` | 0.6/1.5/8 | one source |
| `supermarket.mixed-nuts-kg` | 12/22/35 | one source |
| `tailor.suit-made` | 250/500/900 | one source |
| `tiler.floor-per-m2` | 7/12/25 | one source, indirect price |
| `tiler.replace-few-tiles` | 25/40/80 | one source |
| `tiler.wall-per-m2` | 8/13/28 | one source, indirect price |
| `towing.per-km` | 1/1.5/2.5 | one source, only ad summaries, indirect price |
| `travel-agency.ticket-fee` | 10/25/45 | indirect price |
| `tv-repair.backlight` | 40/60/100 | one source, only ad summaries, indirect price |
| `tv-repair.power-board` | 30/50/80 | one source, indirect price |
| `tv-repair.visit-fee` | 5/10/20 | one source, only ad summaries |
| `tv-repair.wall-mount` | 10/20/40 | one source, only ad summaries |
| `tyres.balancing-4` | 8/12/16 | one source, indirect price |
| `tyres.puncture` | 2/3/5 | one source, indirect price |
| `upholsterer.dining-chair` | 12/20/35 | one source, indirect price |
| `upholsterer.foam-cushion` | 12/22/35 | one source, only ad summaries, indirect price |
| `upholsterer.sofa-3-seat` | 180/300/600 | one source, only ad summaries, indirect price |
| `vet.rabies-vaccine` | 15/25/50 | one source |
| `water-tank-cleaning.building-underground` | 80/150/300 | one source, only ad summaries, indirect price |
| `wedding-planner.percent` | 5/8/12 | one source |
| `wedding-planner.planning-fee` | 1500/3000/6000 | one source, indirect price |
| `welder.window-grille-per-m2` | 40/70/120 | only ad summaries, indirect price |

## Every 6 months

Fuel, gas, bread and the generator tariff change often. Ask Claude to refresh the `official` rows (about 10 minutes of searching).
