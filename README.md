# poornhwa

A self-hosted reader for adult manhwa and webtoons. You upload the series and chapters yourself
through an admin panel, and readers get a webtoon-style reader behind an 18+ age gate. It runs on
Render's free tier, with data in Supabase and images in a private Telegram channel.

## Features

- **Age gate:** every page and image needs an 18+ confirmation (a signed cookie that lasts 30 days).
  Images under `/media` return 403 without it, so they can't be hotlinked around the gate.
- **Look and feel:** a dark, black-cherry and crimson theme with Playfair Display and Inter (bundled
  locally under the SIL Open Font License), soft drifting light, film grain, and glass panels. It
  respects `prefers-reduced-motion`.
- **Moods:** three colour themes (Crimson night, Amethyst haze, Noir & gold) from the Mood menu,
  remembered between visits and applied before the page paints.
- **Scarlet, the hostess:** an animated SVG character (an adult woman: flirty, never nude) who sits in
  the corner of the public pages. Her eyes follow the pointer, and she blinks and winks. Click her for
  a blown kiss and a line, plus shortcuts (Surprise me, Continue reading, Change the mood). She reacts
  with heart eyes when you save a series, and greets you once per visit by time of day. "Hide for now"
  tucks her away into a small heart button. She also appears on the age gate and at the end of each
  chapter, stays out of the reader, and disappears in discreet mode.
- **Interactive buttons:** buttons lean toward the cursor, primary buttons have a spinning glow edge
  and throw hearts when clicked, and a soft spotlight follows the pointer across the hero.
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
- **Admin panel ("Backstage" at `/admin`):**
  - a sidebar layout that turns into a top bar on phones
  - a dashboard with totals (series, chapters, pages, views, open reports), a 14-day uploads chart,
    the most-read series, recent chapters, a "needs attention" list (no cover or no chapters), and
    image-storage health with a **Check again** button
  - a series list you can filter by text and by status, plus a ★ to **pin** a series to the front of
    the home page carousel
  - series editing with a live cover preview, tag chips, and a description counter
  - chapter upload by drag and drop, with page thumbnails in filename order (`001.jpg`, `002.jpg`…).
    You can remove pages before sending, and files that are too big get a warning. A progress bar
    shows the upload, and errors appear without leaving the page.
  - renumbering or retitling a chapter in place
  - deleting a series only after you type its title
  - a report queue with Open, Resolved and All tabs; urgent reports come first, and resolved ones can
    be reopened
- **Telegram import:** chapters posted in your own Telegram group or channel land in an admin inbox.
  Nothing is downloaded or re-uploaded: the site points at the files already on Telegram. See
  [Importing chapters from your Telegram group](#5-importing-chapters-from-your-telegram-group).
- **Moderation:** a Report button on every series and chapter, and a report queue in the admin panel
  that lists suspected-minor reports first. Creating a series requires confirming that all characters
  are adults and that you have the rights to publish the work.
- **Security:**
  - uploads are checked by their file contents (JPEG, PNG, GIF, WebP, AVIF) and saved under random names
  - CSRF tokens on admin forms, signed cookies, and a login lockout after 5 failed attempts
  - a strict Content Security Policy, and `noindex` on every page

## How it's put together

- **Supabase (Postgres)** stores everything except the images: series, chapters, tags, reports, and
  the key used to sign cookies. Tables are created automatically on first start, in their own
  `poornhwa` schema. They're kept out of `public` because Supabase exposes `public` through its REST
  API with a key that is meant to be public, and so they can't clash with other tables there.
- **A private Telegram channel** stores the images. A bot posts each cover and page to the channel as a
  file (uncompressed), in albums of 10. The database keeps Telegram's `file_id`, and `/media/<id>`
  streams the image back through the server, behind the age gate. Recently viewed images are cached
  in memory (`MEDIA_CACHE_MB`, 64 MB by default), and browsers cache them for a year.
- **Render** runs the Docker image. `/healthz` is the health check for Render and UptimeRobot.

## Deploying on Render (free)

### 1. Supabase

1. Create a project at supabase.com. Pick the region closest to where you'll run Render.
2. Click **Connect**, then copy the **Session pooler** connection string and put your database password
   into it. Render can only connect over IPv4, and Supabase's direct connection is IPv6-only, so use
   the pooler.
   It looks like `postgresql://postgres.abcd1234:PASSWORD@aws-0-us-west-1.pooler.supabase.com:5432/postgres`.

### 2. Telegram

1. In Telegram, message **@BotFather**, send `/newbot`, and copy the **token** it gives you.
2. Create a **private channel**. Add the bot as an **administrator** with permission to post and
   delete messages.
3. Find the channel ID:
   1. Post any message in the channel.
   2. Open `https://api.telegram.org/bot<TOKEN>/getUpdates` in a browser.
   3. Copy `channel_post.chat.id`. It starts with `-100`, for example `-1001234567890`.

   If that page shows `"result":[]`, post another message and reload.

### 3. Render

1. Push this repo to GitHub.
2. In Render, choose **New → Blueprint** and select the repo. `render.yaml` sets up a free Docker web
   service with `/healthz` as its health check.
   - Or choose **New → Web Service → Docker**, and set **Health Check Path** to `/healthz` yourself.
3. Fill in the environment variables: `DATABASE_URL`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHANNEL_ID`,
   `ADMIN_PASSWORD` and, optionally, `CONTACT_EMAIL`. The blueprint generates `SESSION_SECRET` for you.
4. Deploy. The log should say `Storage: Telegram channel "…" via @yourbot`. If it says `NOT WORKING`,
   the reason follows. It's also shown at the top of `/admin`.
5. Optional: add the demo series by running `npm run seed` from your own computer, with the same
   environment variables in a `.env` file. Remove them later with `npm run seed -- --reset`.

### 4. UptimeRobot

Render's free tier puts the service to sleep after 15 minutes without traffic.

1. In UptimeRobot, add a monitor: type **HTTP(s)**, URL `https://<your-app>.onrender.com/healthz`,
   interval **5 minutes**.
2. `/healthz` answers `200 {"status":"ok","db":"ok",…}`. It answers `503` if the database can't be
   reached, so you also get an alert when Supabase is down. Each check runs a tiny query, which also
   stops Supabase from pausing a free project after a week without activity.

### 5. Importing chapters from your Telegram group

If your chapters are already posted in **your own** Telegram group or channel, the bot can collect
them so you don't upload them again. The site stores only a reference to each file, so it uses no
extra space, and deleting a chapter on the site never deletes your posts.

1. Add your bot to the group or channel and make it an **admin**. It needs no special rights, but
   bots only see every message when they're admins.
2. Post anything there. Open **Backstage → Telegram**, and click **Allow** next to the chat.
3. From now on, pages posted there appear in the inbox, grouped into likely chapters. A caption like
   `Velvet Rooms Ch 12` picks the series and chapter number. Check the pages, untick any you don't
   want, use **Merge with next** if one chapter was split, and click **Import as chapter**.
4. **Older chapters:** Telegram doesn't let bots read past messages. Forward the old posts to your bot
   in a private chat, allow that chat on the same page, and import them the same way.

Notes:

- Post pages **as files**, not photos. Telegram shrinks photos, which ruins long webtoon strips.
- Bots can't download files over 20 MB, so those are flagged and can't be imported.
- On Render this uses a webhook at `/telegram/webhook`, set up automatically from Render's
  `RENDER_EXTERNAL_URL`. If the Connection box says it isn't connected, click **Reconnect**.
- Only bring in work you own or are licensed to publish. The rights confirmation you give when you
  create a series covers imported chapters too.
- Don't run the site locally with the production bot and `TELEGRAM_POLLING=1`: polling removes the
  webhook. Use a second bot for testing; the live site also restores its webhook when it restarts.

### Free-tier limits to know

- **Render:** 750 instance hours a month, enough for one service running all month. About 100 GB of
  outbound bandwidth a month. Every image passes through the server, so bandwidth is the limit you'll
  hit first; the memory cache and browser caching help.
- **Supabase:** a 500 MB database. Images don't count, since they're in Telegram, so that's plenty.
- **Telegram:**
  - bots can download files only up to **20 MB**, so each page must be under 20 MB (normal for
    webtoon pages)
  - Telegram limits how fast a bot can post. Big chapters upload in albums of 10, and the server
    waits and retries when Telegram says to slow down
  - keep your original files somewhere else too: Telegram can remove a channel or bot, and the images
    go with it

## Running locally

Requires Node.js 22 or later and a Postgres database. That can be your Supabase project, or a local
one from `docker compose up db`.

```bash
npm install
```

```bash
cp .env.example .env    # then fill in DATABASE_URL and ADMIN_PASSWORD
```

```bash
npm run seed            # optional: adds 6 demo series made of abstract placeholder art
```

```bash
npm run dev
```

Open http://localhost:3000. The admin panel is at `/admin`. If the `TELEGRAM_*` variables are empty,
images are saved in `uploads/` instead.

To run the app and a database together in Docker, use `docker compose up --build`. The app is then at
http://localhost:3000, and the admin password is `admin` unless you set `ADMIN_PASSWORD`.

| Variable | Default | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | *(required)* | Postgres or Supabase connection string |
| `TELEGRAM_BOT_TOKEN` | *(unset: local disk)* | Bot token from @BotFather |
| `TELEGRAM_CHANNEL_ID` | *(unset: local disk)* | Private channel ID, like `-1001234567890` |
| `ADMIN_PASSWORD` | *(unset: admin disabled)* | Password for `/admin` |
| `SITE_NAME` | `Poornhwa` | Name shown in the header and titles |
| `CONTACT_EMAIL` | *(none)* | Takedown contact shown on `/policy` |
| `SESSION_SECRET` | generated and stored in the database | Key for signing cookies |
| `PORT` | `3000` (`10000` in Docker) | HTTP port |
| `NODE_ENV` | — | `production` marks cookies `Secure` and sends HSTS |
| `MEDIA_CACHE_MB` | `64` | Memory used to cache images fetched from Telegram |
| `DB_SCHEMA` | `poornhwa` | Postgres schema that holds the app's tables |
| `PG_POOL_MAX` | `5` | Maximum database connections |
| `TELEGRAM_API_BASE` | `https://api.telegram.org` | Point at a self-hosted Bot API server to lift the 20 MB limit |
| `UPLOADS_DIR` | `uploads/` | Image folder when Telegram isn't configured |
| `PUBLIC_URL` | Render's `RENDER_EXTERNAL_URL` | Site address, used for the Telegram import webhook |
| `TELEGRAM_POLLING` | — | `1` makes the bot poll for updates instead of using a webhook (local testing; use a separate bot) |

## Layout

```
src/server.js        routes, age gate, admin auth, uploads, /healthz
src/db.js            Postgres schema and queries
src/storage.js       image storage: Telegram channel, or local disk in development
src/telegram-inbox.js  Telegram import: webhook/polling, inbox batches, importing chapters
src/views.js         public page templates
src/admin-views.js   admin templates (public/js/admin.js drives the admin pages)
src/mascot.js        Scarlet, the SVG hostess (shared by the widget, age gate and reader)
public/              CSS, fonts, and the site script (pre.js applies discreet mode before first paint)
scripts/seed.js      demo data
Dockerfile           production image
render.yaml          Render blueprint
docker-compose.yml   local app and Postgres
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
- **Hosting and payments:** check the acceptable-use rules of every service you rely on (Render,
  Supabase, Telegram, your domain registrar, any payment processor). Many restrict adult content.
- **Operations:** set a `CONTACT_EMAIL` for takedowns, back up the Supabase database (Supabase →
  Database → Backups, or `pg_dump`), and keep your original image files.
