# poornhwa

A self-hosted reader for adult manhwa and webtoons. You upload the series and chapters yourself
through an admin panel, and readers get a webtoon-style reader behind an 18+ age gate.

## Features

- **Age gate:** every page and image needs an 18+ confirmation (a signed cookie that lasts 30 days).
  Images under `/media` return 403 without it, so they can't be hotlinked around the gate.
- **Look and feel:** a dark, black-cherry and crimson theme with Playfair Display and Inter (bundled
  locally under the SIL Open Font License), soft drifting light, film grain, and glass panels. It
  respects `prefers-reduced-motion`.
- **Home page:**
  - an auto-rotating carousel of the most-read series; hovering pauses it, and you can swipe it on phones
  - a "Trending" row with big ranking numbers, a "Fresh & new" row, and "Pick up where you left off"
  - cards tilt toward the cursor and reveal a description, tags and a Read button on hover
  - a heart on every card, with a burst animation and a saved-count badge in the header
- **Search:** live suggestions as you type, with arrow-key navigation. Press `/` to focus it. The full
  results page filters by tag and sorts by updated, popular, new or A–Z.
- **Surprise me:** `/random` opens a random series.
- **Discreet mode:** blurs every cover until you hover it, and stays on between visits. Pressing `Esc`
  twice leaves the site at once (it replaces the page, so Back doesn't return to it).
- **Series page:** a blurred cover backdrop, stats, a chapter filter, a sort toggle, read and current
  chapter markers, NEW badges, and an "If you liked this…" row matched by tags.
- **Reader:**
  - vertical scroll mode, or paged mode where you click, tap or swipe the sides of a page
  - zoom buttons, fullscreen, and a page counter
  - the top bar hides as you scroll down; tap a page to bring it back
  - the end-of-chapter screen has a "Loved it" heart, and moves to the next chapter after a 6-second
    countdown unless you choose "Stay here"
  - it preloads the next chapter and remembers where you stopped
  - keyboard: `←` `→` change chapter (or page, in paged mode), `M` switches mode, `F` is fullscreen, `+` `−` zoom
- **My library:** favourites and reading history, kept in the reader's browser. No accounts needed.
- **Admin panel:** create and edit series, upload a chapter by selecting all its page images at once
  (they're ordered by filename: `001.jpg`, `002.jpg`…), and delete chapters or series.
- **Moderation:** a Report button on every series and chapter, and a report queue in the admin panel
  that lists suspected-minor reports first. Creating a series requires confirming that all characters
  are adults and that you have the rights to publish the work.
- **Security:**
  - uploads are checked by their file contents (JPEG, PNG, GIF, WebP, AVIF) and saved under random names
  - CSRF tokens on admin forms, signed cookies, and a login lockout after 5 failed attempts
  - a strict Content Security Policy, and `noindex` on every page

## Running it

Requires Node.js 22.13 or later. It uses the built-in `node:sqlite`, so there's no native build step.

```bash
npm install
```

```bash
npm run seed            # optional: adds 6 demo series made of abstract placeholder art
```

```bash
ADMIN_PASSWORD='choose-a-long-password' npm start
```

Open http://localhost:3000. The admin panel is at `/admin`.

| Variable | Default | Purpose |
| --- | --- | --- |
| `ADMIN_PASSWORD` | *(unset: admin disabled)* | Password for `/admin` |
| `PORT` | `3000` | HTTP port |
| `SITE_NAME` | `Poornhwa` | Name shown in the header and titles |
| `CONTACT_EMAIL` | *(none)* | Takedown contact shown on `/policy` |
| `SESSION_SECRET` | auto-generated into `data/.secret` | Key for signing cookies |
| `DB_PATH` | `data/poornhwa.db` | SQLite database file |
| `UPLOADS_DIR` | `uploads/` | Where cover and page images are stored |
| `NODE_ENV` | — | Set to `production` to mark cookies `Secure` (needs HTTPS) |

To remove the demo series later, run `npm run seed -- --reset`, or delete them in the admin panel.

## Layout

```
src/server.js        routes, age gate, admin auth, uploads
src/db.js            SQLite schema and queries
src/views.js         public page templates
src/admin-views.js   admin templates
public/              CSS, fonts, and the site script (pre.js applies discreet mode before first paint)
scripts/seed.js      demo data
```

## Before you go live

Running an adult site comes with legal duties that depend on where you and your readers are:

- **Rights:** only publish work you own or are licensed to distribute. Don't fill the site by scraping
  other sites.
- **Age verification:** several US states, the UK (Online Safety Act) and the EU have rules that
  require stronger checks than a click-through gate. Check what applies to you; you may need a
  third-party age-verification provider.
- **Minors:** never host sexual content depicting or appearing to depict minors. Act on reports at
  once. In many countries, operators are legally required to report CSAM (in the US, to NCMEC).
- **Hosting and payments:** many hosts, CDNs and payment processors forbid adult content. Pick
  providers that allow it.
- **Operations:** put HTTPS in front of it (Caddy or nginx), set `NODE_ENV=production`, set a
  `CONTACT_EMAIL` for takedowns, and back up `data/` and `uploads/`.
