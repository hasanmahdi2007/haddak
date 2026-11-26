# Haddak launch playbook: getting people in early

Written 2026-11-17. Companion to `IDEAS.md` (research) and `PROJECT.md` (validation rules). Two sides must grow together: **providers** (supply) and **people searching** (demand). Supply comes first, in one small area.

## A. Providers (supply)

| # | Tactic | Why it works in Lebanon | Cost |
|---|---|---|---|
| 1 | **List them yourself, on the spot** (3 minutes with their phone: photos, pin, price) | Removes all effort; most owners will never fill a form alone | Time |
| 2 | **Founding member badge + free featured year** for the first 100–200 | Status and a real head start over competitors who join later | $0 |
| 3 | **Free QR door poster** printed for them (Share → Poster) | A visible, physical sign; customers scan instead of asking for the number | ~$0.30 each |
| 4 | **"Your shop's page" link** they can put in their WhatsApp status and Instagram bio | A free mini-website; many shops have none | $0 |
| 5 | **Show them the numbers** (views, WhatsApp taps, confirmed hires) after 1–2 weeks | Proof beats promises; it is what later sells featured placement | $0 |
| 6 | **"Bring three, get featured"**: a provider who brings 3 others gets 3 months featured | Providers know other providers; spreads within trades | $0 |
| 7 | **Start with one trade group**: solar, batteries, generators (power first) | Urgent, high-value, everyone needs them; one clear message | $0 |
| 8 | **Verified badge as a selling point** ("customers trust verified people more") | Trust is the biggest problem in Lebanese services | Your time |
| 9 | **Student area captains** (paid per verified listing, e.g. $1–2) once you stall | Scales your door-to-door without hiring | Small |
| 10 | **Offers / discount banner for free** during launch | Gives shops a reason to post and come back | $0 |

Script for a shop owner: *"I'm launching Haddak, an app where people nearby find you and message you on WhatsApp. Listing is free forever, and the first 100 get a Founding member badge and a free featured year. I'll set it up for you right now, 3 minutes, and print you a QR sign for the door."*

## B. People searching (demand)

| # | Tactic | Why it works in Lebanon | Cost |
|---|---|---|---|
| 1 | **WhatsApp number "Ask Haddak"**: people send a voice note or text, you answer with 2–3 providers and the app link | Everyone is on WhatsApp, including older people; no install needed to try | $0 |
| 2 | **Building QR signs with the natour** (elevator or entrance: "Need a plumber, electrician, solar? Scan") | Right where the need happens; neighbours trust each other | ~$0.30 per sign |
| 3 | **Local WhatsApp and Facebook groups** (neighbourhood, university, parents' groups): answer "who knows a good…?" questions with a Haddak link | These questions are asked every day; be the helpful answer, not spam | $0 |
| 4 | **Providers' own customers**: the QR on the door and the link in their status bring their customers into the app | Every provider becomes a distribution channel | $0 |
| 5 | **Seasonal pushes**: before winter (batteries, generators, heaters), before summer (AC service, water tanks), during outages | Ties Haddak to real moments of need | $0 |
| 6 | **Diaspora angle**: "find a trusted technician for your parents in Beirut", shared in diaspora groups | Lebanese abroad pay and worry about family at home | $0 |
| 7 | **Jarak AI as the hook**: short videos of someone typing *"baddé sankari 2arib"* and getting a plumber in 2 seconds | Fun, local, shows the app understands Lebanese | $0 |
| 8 | **University launch**: students as first users (tutors, laptop repair, phone repair, barbers) and as captains | Dense, connected, tech-friendly, you are already there | $0 |
| 9 | **"Did you hire them?" reviews** shown as "Hired through Haddak" | Real, believable reviews make people come back and recommend | Built |
| 10 | **Referral later**: "invite a neighbour, both get a free featured week" (for providers) or early-access perks | Only after there is something worth inviting to | $0 |

## C. Trust signals that make people try a new app

- Verified badge, real photos, real prices and hours on every listing.
- "Confirmed hires" count and "Hired through Haddak" reviews.
- No sign-up needed to search and contact.
- Arabic first, with Lebanese wording; Jarak AI understands Arabizi.
- Free for people searching, always.

## D. What not to do yet

- Paid ads before 50+ providers in one area (people arrive, find nothing, never return).
- Launching in many areas at once.
- Copying listings from Google (against their terms, and those people did not agree).
- Charging providers before you can show them real numbers.

## F. Seeding and claiming plan (founder decision 2026-11-26) — do not drop

Every launch step builds on this. In one line: **fill the map from free data, fix the missing phone numbers by walking the streets, turn every phone number into a claim invitation, and approve a claim only when the person proves they control the business** (in person, by phone, or by proof), the way Google Business Profile does it with its postcard code, phone and video checks. Grow one area at a time, in the order Jarak's "Wanted" tab shows.

### F1. How a claim is approved

Sending a claim never makes a listing anyone's. One of these three checks must pass first, strongest first:

| Level | Check | Used when | Result |
|---|---|---|---|
| 1. In person | The founder (or a trusted student captain) is at the shop and hands the owner a **claim poster with a one-time code**. Scanning it and signing in approves the claim at once: only someone standing in the shop has that code | Every shop visited | Claimed. Verified too when the founder saw the shop and the owner in person |
| 2. Phone | The listing has a phone number (OpenStreetMap, the shop sign, or a user). The founder calls or WhatsApps **that** number from the Claims tab: "Did you ask to claim X on Haddak?" Whoever answers the shop's own phone controls it. Later: an automatic 6-digit code to that number by WhatsApp or SMS (costs per message) | Listing has a phone | Claimed |
| 3. Proof | The listing has no phone, so proof is **required** before the claim can be sent: a photo taken inside the shop showing the sign and a one-time code the app shows (e.g. `HDK-4821`) written on paper, or the business licence / commercial registration | Listing has no phone | Claimed after the founder checks it |

Rules for all three:

- **Claimed is not verified.** The verified badge stays a separate check (and is lost again when name, category or phone change, see `API.md`).
- The claim records how it was proven: `code`, `call` or `proof`.
- An approved claim can be taken back (admin "Revoke": the listing is unclaimed again). "Someone else claimed my business" is a report reason.
- One-time codes: single use, tied to one listing, expire after 60 days.

### F2. Seeding: from a thin map to full areas

The problem in numbers (2026-11-26): 3,002 OpenStreetMap listings, only **196 (6.5%) with a phone**. A listing nobody can call is worth little to someone who needs a plumber now. Fixing phone numbers matters more than adding listings.

Layers, cheapest first:

1. **Free open data.** OpenStreetMap (imported) plus the v2 re-import (B32). Never copy listings from Google, Facebook or Instagram: their terms forbid it, and those owners never agreed.
2. **Street capture — the main lever.** An admin-only mode in the app: walk a street, photograph the storefront sign, the GPS sets the pin, type the name, the phone (most signs show one) and the category: about 30 seconds a shop. A shop already in OpenStreetMap gets the phone added to its listing, not a duplicate. Guess: 60–100 shops an hour on a busy street; measure it on the first walk. Later an AI model can read the sign from the photo (cents per photo; only once `V1_SCOPE.md` allows it).
3. **Leave a claim poster.** If the owner is there: the 3-minute pitch (script in A) and the poster with its claim code, so the claim is approved on the spot (level 1). If not, the listing now has a phone, so level 2 works later.
4. **Every phone number is an invitation.** A personal WhatsApp from the founder: "Your shop X is on Haddak, people nearby can find you. Claim it for free and get the Founding member badge." Sent by hand, a few a day, never in bulk (WhatsApp blocks numbers that people report as spam). A reply from that number already passes level 2.
5. **Users fill the gaps.** A listing without a phone shows "Know their number? Add it", which goes to the founder's queue like suggestions do. "Suggest a place" for missing shops already exists.
6. **Providers bring providers.** Each verified provider gets 3 invite claim codes for people they know in other trades ("Bring three, get featured", A6), so referrals can be counted.
7. **Scale with captains.** When the founder's own hours run out: student area captains (A9) with the same capture mode and posters, paid per listing that **ends up claimed**, not per photo. Growth then costs money, not the founder's time.

Order and expansion:

- **One area at a time.** The next categories to fill come from Jarak's "Wanted" tab (what people asked for and did not find), plus the power-first trades (A7).
- **An area is full** when each of its 20 most-searched categories has at least 3 listings with a phone within 1 km. Only then the next area. The admin page shows this coverage per area (B39).
- **Professional registries** (doctors, pharmacists, engineers, lawyers) are for checking a licence during verification, not for copying, unless their terms allow it (F12).

To build: B36 (claim checks), B37 (street capture), B38 ("Know their number?"), B39 (area coverage). Founder: F11 (first field day), F12 (registries).

## E. Weekly numbers to watch (from `IDEAS.md`)

Providers listed in area 1 · listings with a phone in area 1 (and their share of all listings) · claims by level (code, call, proof) · searches per week · search → WhatsApp/Call tap rate · confirmed hires · WhatsApp concierge requests · QR scans per building.
