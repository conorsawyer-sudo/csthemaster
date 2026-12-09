# Product photos

## Swapped to a clean official image (your photo moved to the second thumbnail)
| Product | New main image | Your photo (now 2nd) |
|---|---|---|
| Ascended Heroes Booster Bundle (6 pack) | img/ascended-heroes-booster-bundle.webp | img/ascended-heroes-booster-bundle-photo.webp |
| Storm Emerald Japanese Booster Box | img/storm-emeralda-booster-box.webp | img/whatsapp-image-2026-11-16-at-17.07.38.jpeg |
| Pokémon TCG Mega Symphonia Japanese Booster Box | img/mega-symphonia.webp | img/mega-symphonia-booster-box-photo.webp |
| Pokémon TCG 30th Celebration Japanese Booster Box | img/30th-celebration.webp | img/30th-celebration-jp-booster-box-photo.webp |

## Please replace (phone photo, cardboard box or busy background, no clean image in /img)
- Pokémon TCG 30th Celebration Booster Bundle (6 Packs) – English (img/image.jpg: phone photo on a busy backdrop)
- Pokémon TCG 30th Celebration Ultra-Premium Collection – Day (English) (dim blue-lit photo)
- Pokémon TCG 30th Celebration Ultra-Premium Collection – Night (English) (same photo as Day)
- Pokémon TCG 30th Celebration Elite Trainer Box – Sealed (English) (photo on a dark background)
- Ninja Spinner Japanese Booster box - 30 packs (phone photo in front of stacked stock)
- Random Japanese PSA Slab – Graded Pokémon Card (photo of a box of slabs)
- Destined Rivals Elite Trainer Box case (photo of the shipping carton; fine for a case, but a clean ETB image as main would sell better)

Optional: the four English booster pack photos (Surging Sparks, Phantasmal Flames, Mega Evolution, Destined Rivals) are on your branded INT TCG backdrop.
They look deliberate, so they were left alone. A clean Destined Rivals pack image exists (img/destined-rival-booster-pack-10-cards-sealed-must-have.webp) but it is only 315×567 px, too small for a main photo.

To add a clean image: /admin > Shop > Products > the product > Photo. Your own photo can go in "More photos".

## Speed changes made
- Compressed: image.jpg 3.9MB → 385KB; 3 screenshots and 1 PNG (1.5–2.3MB each) → WebP 100–190KB; 4 pack photos ~900KB → ~320KB; 2 WhatsApp photos ~440KB → ~310KB.
- Quick view, cart and toast images now load resized through Netlify's image CDN, not the full-size originals.
- Homepage hero video no longer downloads up front: the poster shows first and the 2.3MB video starts after the page has loaded.
- Intro sound now starts muted; visitors switch it on with the Sound button. The ♪ interface-sounds button was already off by default.
- Product and category images were already lazy-loaded below the fold.
