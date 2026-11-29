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

Updated 2026-11-30 (the "Fresh" contract that stood here was replaced by Signal on 2026-11-29; this is Signal with the founder's second round of notes).

THESIS: The clean delivery-app standard people here already trust (Toters, Talabat), played straight and professional, with the brand doing the talking: the logo's midnight, deep teal, aqua and amber; real product pictures; banners; small motion. Refused: 3D emoji or cartoon art, grey screens with one accent, black blocks that hide things.

OWN-WORLD: White cards on a faint cool ground; midnight running into deep teal for the hero and dark banners; aqua for Jarak AI; living amber (`#FFBD59`) for Haddak's moments; the two-d brand mark as a watermark; category hues as app-icon squares, turning into pale washes behind real product cut-outs once the picture set exists. Geist for Latin, Readex Pro for Arabic.

STORY: The visitor sees at once what Haddak does (the question, the search, the pictures of every kind of help), trusts it (Verified, prices), and gets to a person in two taps, or asks Jarak AI from the button that is always under the thumb.

FIRST VIEWPORT: Home. The wordmark top bar; the midnight-to-teal hero with the question and the search bar; the distance chips; the banner strip; the start of the category grid; the aqua Jarak AI pill floating at the bottom.

FORM: the category standard (canon); seed:a49c325b828b8b57. Signature: the hero gradient with signal rings, the brand-mark banners and the floating aqua Jarak pill; motion grammar: fade-up entrances, springy presses, banner auto-slide, one rise and three sheens on the Jarak pill, all off under Reduce Motion.

FINISH: unreviewed and undocumented is unfinished; DESIGN.md records every piece; every shipping picture carries its provenance (made from `assets/art/PROMPTS.md`).

## Unresolved

- The picture set (23 categories, 4 banners) has to be generated outside the code (image AI); until then tiles keep the hue square and line icon.
