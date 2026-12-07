# MONARCH design specification

Extracted from `MONARCH (3).html` (`data-portal="customer"`) and checked against the readable sources that the bundle was built from: `web/src/styles.css`, `web/src/App.jsx`, `web/src/ctx.js`, `web/src/i18n.js`, `web/src/ui.jsx`, and for the merchant portal `web/src/dash/dash.css` plus `web/src/dash/merchant/MerchantApp.jsx`.

The desktop stage, side caption, and fake status bar are prototype chrome. The phone UI is the 392×852 `.screen`. The operating system draws the status bar in the Flutter apps.

## Fonts

| Role | Family name | Weights | When |
| --- | --- | --- | --- |
| Arabic UI | IBM Plex Sans Arabic | 400, 500, 600, 700 | `lang=ar` body |
| Latin UI and numerals | Inter | 400, 500, 600, 700 | `lang=en` body, `.mono`, prices |
| Display | Playfair Display | 600, 700 | English wordmark and English dashboard titles |

`ThemeData.fontFamily` uses those names with spaces, matching the CSS `font-family`. Flutter resolves fonts that live in `monarch_core` as `packages/monarch_core/` plus that family name. Arabic mode falls back to Inter only for a missing glyph. English mode falls back to IBM Plex Sans Arabic so Arabic names still render. Roboto is not named.

Files live in `apps/monarch_core/assets/fonts/`. IBM Plex and Playfair keep their existing OFL files. Inter 4.1 static TTFs are from the OFL release (`extras/ttf`).

## Color

Light customer (`:root`):

- purple `#6C2BD9`, purple-600 `#5A1FC0`, purple-700 `#3E128F`, purple-50 `#F1EAFD`
- night `#0D0D1A`, white `#FFFFFF`, grey `#F5F4F8`
- gold `#D6B46A`, gold-2 `#EBD59C`, gold-3 `#A9823A`
- bg/surface `#FFFFFF`, surface-2 `#F5F4F8`, surface-3 `#EDEBF3`
- text `#0D0D1A`, text-2 `#5C5B70`, text-3 `#9C9AAE`
- line `rgba(13,13,26,.07)`
- glass `rgba(255,255,255,.72)`

Dark customer (`[data-theme=dark]`):

- bg `#0D0D1A`, surface `#161628`, surface-2 `#1C1C31`, surface-3 `#25253D`
- text `#F4F2FA`, text-2 `#B3B0C8`, text-3 `#7A7893`
- line `rgba(255,255,255,.07)`
- purple-50 `rgba(124,66,230,.18)`, accent `#8B55F0`, price `#A57BF5`
- glass `rgba(22,22,40,.66)`

Section personalities:

- restaurants accent `#B4532A` / dark `#E2814F`
- cafes accent `#7A5235`, text `#2C1E15` / dark accent `#CFA67F`
- products accent `#6C2BD9` / dark `#8B55F0`
- tourism `#17695F` (app section identity; the customer CSS does not define `.t-tour`)

Merchant dashboard (`dash.css`) uses the same purple, night, and gold, with bg `#F5F4F8`, card `#FFFFFF`, card-2 `#FAF9FC`, input `#F5F4F8`, line `rgba(13,13,26,.08)`. Status colors: green `#1E8A5A`, red `#C2412D`, amber `#B07A12`, each with a 50 tint. Dark dashboard bg `#0A0A14`, card `#131324`.

## Space, radius, shadow

- `--pad` 18, `--sat` 48 (prototype status inset; the app uses the real safe area instead)
- gaps used in components: 6, 8, 10, 12, 14, 16, 20, 24
- radii: chips 13, icon buttons 14, buttons 16, search 18, world pills 18, bottom nav 26, hero 28, exclusive card 26, device screen 49 (not drawn)
- `--sh-1`: `0 1px 2px rgba(13,13,26,.04), 0 6px 18px -6px rgba(13,13,26,.08)`
- `--sh-2`: `0 18px 40px -18px rgba(13,13,26,.28), 0 2px 6px rgba(13,13,26,.04)`
- `--sh-p`: `0 12px 28px -10px rgba(108,43,217,.55)`
- dashboard `--sh`: `0 1px 2px rgba(13,13,26,.04), 0 10px 30px -14px rgba(13,13,26,.14)`
- sidebar width 256. Drawer below 980px, 0.35s.

## Motion

Easing everywhere: `cubic-bezier(.22, 1, .36, 1)`.

- Splash hold 2.9s, exit opacity 0.7s with 0.1s delay. Glow scale 0.6→1 over 2s, then `breathe` 3s (scale 1.08, opacity 0.8). Letters stagger from 0.75s, 0.07s apart, 0.7s, blur 8→0, y 18→0. Rule line delay 1.35s, 0.9s. Tag delay 1.6s.
- Tab layer: 0.28s, enter opacity 0 and y 10, exit y -6.
- Pushed screens: 0.55s horizontal, from the inline-end (`-100%` in RTL).
- Bottom nav: spring stiffness 380 damping 36, hidden y 130. Indicator spring 420/34.
- Button tap scale 0.95 (customer) and 0.97 (dashboard `.b:active`).
- Keyframes present in the CSS: `tick` 1s steps, `pulse` 2.4s, `wiggle` 2.4s, `shimmer` 1.3s, `breathe` 3s, `kb` 7s, `sheen` 6s, `steam` 2.6s, `mmp` 2.2s, `codeWait` 1.2s. Dashboard: `ld` 1s, `livep` 2s.

Infinite loops are wired on the splash glow and the offer claim button pulse. They are not left running on the home list, because that list stays mounted under the tab stack and would block Flutter's frame settle.

## Customer structure

Bottom nav labels from `i18n.js`: الرئيسية، اكتشف، التصنيفات، المفضلة، حسابي. English: Home, Discover, Categories, Saved, Account.

Nav geometry: inset 14, bottom 14 plus safe area, height 70, radius 26, five columns, background `rgba(13,13,26,.94)`. Active item white, idle `rgba(255,255,255,.5)`. Indicator gradient `#7E40EE` → `#5A1FC0`, radius 18, gold tick 18×3 on top. Label 10.5 / weight 500. Icon 22, stroke 2 when on and 1.7 when off.

Screens, in the order they were rebuilt:

1. Splash, then the nav shell.
2. Home: brand row 48, location row, search 54 radius 18, hero 238 radius 28, section worlds, exclusive and offer strips.
3. Discover: the existing search, filters, and result count.
4. Categories, then the existing section, offer, and vendor routes.
5. Favorites.
6. Account, with notifications sheet route, support, and the coupon list plus QR screen reached from the account card. Claim still calls `POST /public/claims`.

## Merchant structure

Sidebar 256, night background, purple wash at the top, groups at 10.5px tracking 0.14em. Item height 42, radius 12, label 13.5. Active pill gradient `rgba(124,60,236,.95)` → `rgba(84,25,190,.95)`. Top bar height 68, content padding 24/28 (18/14 under 980). Buttons `.b` height 40 radius 12; primary gradient `#7C3CEC` → `#6C2BD9` → `#5419BE`.

Nav items follow `MerchantApp.jsx`, filtered by the same `can()` the app already uses: الرئيسية، مسح، العروض، الفروع، ملف المتجر، الموظفون والصلاحيات، الوثائق، التقارير والمالية، سجل الكوبونات، التقييمات، الرسائل والدعم.

## Pixel comparison

The customer reference was the running Vite app (`web`, port 5173), which is the same UI as `MONARCH (3).html`. A 392×852 device frame was measured in layout (`getBoundingClientRect`), but a full-height bitmap of that frame could not be captured: screenshots of the wide viewport repeated the top 326px of the phone. The comparison below uses a phone-width viewport, 430×900, where the reference device fills the window, and a Flutter widget capture of the home shell at the same size with the real IBM Plex, Inter, and Playfair files loaded.

Pixels match when each channel differs by at most 18/255. The outer 12px are inset so the prototype bezel is not counted. The header band is the top 150px of the Flutter image against the reference shifted down 5px (the shift that scored highest).

| Region | Match |
| --- | --- |
| Header, 150px, inset 12px, shift 5px, tolerance 18 | 92.02% |
| Same header, tolerance 8 | 27.18% |
| Header extended to 200px (includes the start of the hero photo), tolerance 18 | 85.19% |

92% is not a 100% match. The tight tolerance shows the remaining header pixels are mostly antialiasing and small geometry: the location control is a purple circle in the reference and a plain pin in the app, the search placeholder copy differs, and the preview catalogue text is not the API fixture text. The hero, section grid, and offer rows below that are data differences (names, prices, photos) plus a layout difference: the app keeps the existing section grid and offer strips. The bottom nav was outside the uncorrupted reference bitmap, so it has no pixel ratio. Merchant pages were not pixel-diffed; their shell uses the dash.css measures (sidebar 256, drawer under 980, item height 42, night background) and the existing page widgets.

## Remaining differences

- Customer home now follows the reference order: location, cycling search, hero, world pills, exclusive band, popular ranks, promo banners, section bands, nearby rows, and ending-soon cards with a ticking clock. The offer page has the price ring, four-part countdown, and the claim bar. Remaining header pixels are still not a 100% bitmap match.
- Location chip and search placeholder are not pixel-identical (see the header ratio).
- Discover, account, and favorites keep their existing fields and lists, with bottom padding so the floating nav does not cover the last row. Coupons stay on the account card and still open the existing QR screen. Claim still calls `POST /public/claims`.
- Filled buttons stay 52px tall with the shared theme. Dashboard `.b` is 40px.
- Merchant page bodies (overview, offers, scan, reports, and the rest) keep their current forms and lists inside the new shell. Permissions are unchanged.
- Playfair is registered from one file at weight 600. Weight 700 is synthesized.
- Infinite motion on the home list is not running. Splash hold is 2900ms and the fade is 700ms. Tab motion is 280ms. Pushed routes are 550ms on the horizontal axis. The merchant drawer is 350ms.
