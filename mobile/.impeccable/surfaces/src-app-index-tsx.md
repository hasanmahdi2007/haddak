---
version: 1
slug: "src-app-index-tsx"
primary_target: "src/app/index.tsx"
related_targets: ["src/app/results.tsx","src/app/provider/[id].tsx"]
---

# Surface brief: search flow (Home, Results, Provider profile)

Scope: the three public screens of the Haddak app, `src/app/index.tsx`, `src/app/results.tsx`, `src/app/provider/[id].tsx`, and through the shared tokens every other screen. Visitor mode: Operate. Build path: code-led (native app screens).

Audience and job: someone in Lebanon, on an Android phone, outdoors or at home in daylight, who needs a professional or shop nearby a few times a year. Task: pick a category and a distance, read a ranked list, open one profile, contact on WhatsApp or by phone.

Constraints: Arabic and English as equals with full right-to-left; Material 3 structure and 48 dp targets; tokens only; no green except WhatsApp (founder, 2026-11-17).

How the direction was chosen (2026-11-29): three directions were offered (Street Plate, Shop Signs, and the category standard). The founder chose the category standard ("Clean standard", like Toters and Talabat) and then steered: what matters most is not the layout but the visuals: pictures, colours, little animations and banners. Earlier rejected: stamped paperwork (navy, beige), sea teal; replaced: Pastel (saved at tag `design-pastel-v1`).

## Direction contract

THESIS: The clean delivery-app standard people here already trust, played straight, with the visuals doing the talking: confident colour, 3D pictures, banners, small motion. Refused: grey screens with one accent, flat line-icon grids, gradients, glass.

OWN-WORLD: White cards on a faint cool-grey ground; Haddak blue `#1A56F0` for the Home header, pressing, choosing and Verified; sun yellow `#FFC83D` for Jarak AI, Sponsored, offers, Available now; four soft tints (blue, sun, peach, rose) behind glossy Fluent 3D illustrations. Rubik for Latin, Beiruti and Readex Pro for Arabic. Radius 20 cards, pills for controls.

STORY: The visitor sees at once what Haddak does (the question, the search, the pictures of every kind of help), trusts it (Verified, prices), and gets to a person in two taps.

FIRST VIEWPORT: Home. A full-width blue header with the wordmark, account, saved and language; the question in white bold display; the white search bar lifting off the blue; the location line. A sun-yellow "Ask Jarak AI" card with the sparkles picture overlaps the header's lower edge. Then the distance chips, the banner strip, and a 3 x 3 grid of tinted tiles with 3D pictures.

FORM: the category standard (canon), chosen by the founder over the assigned direction; seed:a49c325b828b8b57. Signature: the illustrated tinted tile and the sliding banner strip; motion grammar: fade-up entrances (280 ms, staggered), springy presses, banner auto-slide, all off under Reduce Motion.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance.

## Unresolved

- No logo exists; the wordmark is set in type.
- The brand blue is one token (`primary`, `hero`, `trust`); the founder may want another hue after seeing it on a phone.
