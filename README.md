# poornhwa

A self-hosted reader for adult manhwa and webtoons. You upload the series and chapters yourself
through an admin panel, and readers get a webtoon-style reader behind an 18+ age gate.

## Features

- **Age gate:** every page and image needs an 18+ confirmation (a signed cookie that lasts 30 days).
  Images under `/media` return 403 without it, so they can't be hotlinked around the gate.
- **Library:** search, tag filters, and sorting by updated, popular, new or A–Z.
- **Reader:**
  - vertical scroll mode, or paged mode where you click or tap the left or right side of a page
  - fit-width or wide toggle, plus a progress bar and a top bar that hides as you scroll
  - keyboard: `←` `→` change chapter (or page, in paged mode), `M` switches mode, `F` switches width
  - remembers where you stopped in each chapter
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
npm run seed            # optional: adds 3 demo series made of placeholder panels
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
public/              CSS and the reader/library script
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
