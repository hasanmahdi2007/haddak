# Haddak pictures: prompts for an image AI

The app is ready for one picture per category and per Home banner, in the style of Toters' category pictures: real-looking products, cut out, colourful, with **Haddak's colours on the packaging or the item next to the product** (the burger stays a burger; its cup and box are Haddak teal). Founder brief, 2026-11-30. No cartoons, no emoji, no 3D toy look.

## How to make them

1. Open ChatGPT (image generation) or another image AI.
2. Paste the **Style sheet** below first, then the line for one picture. Make the **food-drink** picture first: when it looks right, say "same style, same light, same angle as the last image" for every other one, so the set matches.
3. Download each one as **PNG with a transparent background**, square (1024 × 1024).
4. Name it exactly as in the list (for example `food-drink.png`) and put it in:
   - `mobile/assets/art/categories/` for categories
   - `mobile/assets/art/banners/` for banners
5. The app does not ship the 1024 px originals (about 1 MB each). Each picture goes in as WebP with its transparency kept: 256 px for a category, 512 px for a banner (about 20 KB each). Tell Claude the pictures are in and it converts them, or convert them yourself with any image tool.
6. Run `npm run art` in `mobile/`. The app picks them up; anything without a picture keeps its colour square and icon.

The first full set (23 categories, 4 banners) was made by the founder with ChatGPT from this sheet and added on 2026-11-30; the originals are in his `Haddak-Art.zip`.

## Style sheet (paste this first, every time)

> Photorealistic studio product photograph of the object described below, cut out on a fully transparent background (PNG, no backdrop, no floor, no cast shadow on any background). Square 1024 × 1024. Three-quarter view from slightly above, the object centred and filling about 80% of the frame, nothing cropped. Soft, bright, even studio light from the top left, crisp detail, true natural colours on the food or product itself. Brand colours are used only on packaging, wrapping, handles, cups, boxes or a companion item: deep teal #1D6B70, aqua #4CCFC0, midnight #0F1F2B and warm amber #FFBD59. Plain packaging: no text, no letters, no logos, no labels, no numbers. No people, no hands, no faces. Not a cartoon, not an illustration, not a 3D toy render, not an emoji. Clean, premium, modern delivery-app look.

## Categories (`assets/art/categories/`)

| File | The picture |
|---|---|
| `food-drink.png` | A juicy burger with sesame bun, lettuce and cheese, next to a takeaway paper cup in deep teal with an aqua lid and a straw |
| `home-repair.png` | A claw hammer with a deep-teal rubber grip and a steel head, leaning on a small midnight toolbox, an amber tape measure beside it |
| `groceries.png` | A deep-teal paper grocery bag full of fresh vegetables, a baguette and a bunch of herbs sticking out of the top |
| `doctors.png` | A stethoscope with aqua tubing and silver chest piece, coiled beside a small white pill bottle with a deep-teal cap |
| `power.png` | A compact home battery / inverter box in midnight with a thin glowing aqua light strip, a small solar panel leaning behind it |
| `car-services.png` | A car tyre on a silver alloy rim, with a deep-teal motor-oil bottle with an amber cap standing in front of it |
| `beauty.png` | Barber scissors and a comb lying beside a deep-teal glass cosmetic bottle with an amber cap |
| `fashion.png` | A neat stack of three folded t-shirts, the top one aqua, the middle one deep teal, the bottom one white |
| `tech-repair.png` | A smartphone with a cracked screen lying face up, a precision screwdriver with a deep-teal handle beside it |
| `music-lessons.png` | A traditional oud with warm wood and a deep-teal strap, a few sheets of music beside it |
| `tutoring.png` | A small stack of three books with deep-teal, aqua and amber covers, a pencil and reading glasses on top |
| `art-lessons.png` | A painter's palette with blobs of deep-teal, aqua and amber paint, two brushes resting on it |
| `sweets-shops.png` | Lebanese baklava and maamoul arranged in an open deep-teal gift box with an amber ribbon |
| `tailoring.png` | Three spools of thread (deep teal, aqua, amber), a cloth tape measure and a polished leather shoe |
| `photography.png` | A mirrorless camera with a lens and a deep-teal camera strap |
| `fitness.png` | A pair of dumbbells with deep-teal grips and an aqua sports water bottle |
| `home-shops.png` | A modern armchair upholstered in deep teal with an amber cushion, wooden legs |
| `pets.png` | A deep-teal pet bowl full of kibble and an amber rubber ball beside it |
| `everyday-services.png` | A deep-teal cleaning spray bottle, a folded aqua microfibre cloth and a set of house keys |
| `phones-electronics.png` | A modern smartphone standing at an angle with an open aqua wireless-earbuds case beside it |
| `events.png` | A bouquet of fresh white and peach flowers wrapped in deep-teal paper with an amber ribbon |
| `books-gifts.png` | A gift box wrapped in deep-teal paper with an amber satin bow, a hardcover book leaning on it |
| `volunteering.png` | A cardboard donation box full of fresh produce and bread, tied with a deep-teal ribbon |

## Home banners (`assets/art/banners/`)

Same style sheet. These sit on coloured cards (teal, pale aqua, amber, midnight), so each needs a strong, simple shape.

| File | Banner | The picture |
|---|---|---|
| `available.png` | Free right now (teal card) | A deep-teal technician tool bag, open, with tools inside and a small amber alarm clock in front |
| `verified.png` | Checked by hand (pale aqua card) | A clipboard with a blank certificate and an aqua wax seal, a pen beside it |
| `prices.png` | Prices before you call (amber card) | A blank amber price tag on a deep-teal string, lying on a short paper receipt |
| `business.png` | Got a shop or a trade? (midnight card) | A small, detailed miniature shop front with a deep-teal striped awning and an amber door, warm light inside |

## Checking a picture before it goes in

- The background is really transparent (no white or grey box around the object).
- No text or letters anywhere, not even fake ones on the packaging.
- The product looks real; the Haddak colours sit on the packaging or the companion item.
- It matches the others: same angle, same light, same size in the frame.
