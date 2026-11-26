# Price estimates: what the founder does

Claude researched what the web has (`evidence_2026-11.csv`). The rest of the prices are only in private chats, so they need you. Do these in order. Each step makes the sheet more accurate. Paste results into the chat with Claude, and Claude adds them to the evidence file and the sheet.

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

1. **First, the rows with `basis = evidence`.** These are real prices with links. Glance at them and write `yes` in `approved`.
2. **Then the rest.** Write `yes` if the number looks right. Otherwise write your own typical price (for example `20`).
3. **Skip anything you don't know.** It stays an estimate and is never shown to users as survey data.

## Every 6 months

Fuel, gas, bread and the generator tariff change often. Ask Claude to refresh the `official` rows (about 10 minutes of searching).
