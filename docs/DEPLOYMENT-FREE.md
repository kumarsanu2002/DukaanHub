# Free hosting with no payment card: full setup and hosting steps

This guide takes DukaanHub from an unzipped folder on your PC to a live site on the internet.
No credit card is needed for any step. Plan payments stay on Razorpay as they are.

What you use:

| Part | Service | Free plan |
| --- | --- | --- |
| Web app + proxy | Cloudflare Pages | Free, no card |
| API server | Render Free (or Railway Free) | Free, no card |
| Database | Neon Free Postgres | Free, no card |
| File uploads | Supabase Storage | Free, no card |
| Email (real users) | Resend Free | Free, no card |
| Plan payments | Razorpay | Existing setup, fees per payment |

```
Browser
  |-- https://YOUR-PAGES.pages.dev --> Cloudflare Pages
  |                                     |-- static React app (dist)
  |                                     '-- _worker.js proxies /api, /socket.io,
  |                                         /uploads, /store, /sitemap.xml, /robots.txt
  |                                              |
  |                                              v
  |                                   Render or Railway (Docker API, free plan)
  |                                     |-- Neon Free Postgres (DATABASE_URL)
  |                                     |-- Supabase Storage (images, public bucket)
  |                                     '-- Razorpay (plan payments, unchanged)
```

Read the parts in order. Parts A and B are on your PC. Parts C to H are in web dashboards.
Part I to Part N cover checks, updates, backups and problems.

---

## Part A. Run the app on your PC first

Do this before you host anything. It shows that the code works and gives you login accounts.

1. Install **Node.js 20 or newer** from nodejs.org. Check it:

   ```bash
   node -v
   npm -v
   ```

2. Unzip the project and open a terminal in the `dukaanhub` folder.

3. Set the local environment file. The zip has a dummy `.env` for the local database.
   If you start from a clean GitHub clone instead, copy the example first:
   `cp .env.example .env` (Windows: `copy .env.example .env`).
   Open `.env` and set at least:

   ```bash
   NODE_ENV=development
   DATABASE_URL=postgresql://dukaanhub:dukaanhub@localhost:55432/dukaanhub
   JWT_ACCESS_SECRET=<run: openssl rand -hex 32>
   EMAIL_PROVIDER=console
   ```

   On Windows without `openssl`:

   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

   `EMAIL_PROVIDER=console` writes emails (and their links) to the API log. That is fine for local work.

4. Install the packages from the lockfile:

   ```bash
   npm install
   ```

5. Start the bundled local database. Keep this terminal open:

   ```bash
   npm run dev:db --workspace backend
   ```

   This downloads PostgreSQL binaries from npm and listens on port `55432`.
   Other choices: `docker compose up -d db` (then set
   `DATABASE_URL=postgresql://dukaanhub:dukaanhub@localhost:5432/dukaanhub`), or your own
   PostgreSQL 16 database. PostGIS is optional; nearby search falls back to decimal coordinates.

6. Create the tables. This applies every committed migration, including the salon migration
   `20261223120000_salons_services_booking_payments` (services, booking items, booking payment fields):

   ```bash
   npm run db:deploy --workspace backend
   ```

7. Optional but useful: add demo data (two shops, a clinic, a salon, plans and users):

   ```bash
   npm run db:seed --workspace backend
   ```

8. Open two more terminals in the `dukaanhub` folder and start the API and web app:

   ```bash
   npm run dev:api     # API on http://localhost:4000
   npm run dev:web     # web app on http://localhost:3001
   ```

   Open **http://localhost:3001**. Check the API: **http://localhost:4000/health**.

9. Demo accounts from the seed (password `Dukaan@123`; change `SEED_DEMO_PASSWORD` to override):

   | Role | Email |
   | --- | --- |
   | Super admin | `admin@dukaanhub.com` |
   | Shop owner | `owner@royalfashion.in` |
   | Doctor / clinic owner | `doctor@sunriseclinic.in` |
   | Stylist / salon owner | `stylist@glowsalon.in` |
   | Customer | `customer@example.com` |

10. Try these before hosting:
    - Sign in as the customer and open `/salons`. Pick the demo salon "Glow Hair & Beauty Salon".
    - Pick two or more services in one visit and book a slot. The fee is the sum of the services.
    - Sign in as `stylist@glowsalon.in`, open **Salon dashboard**, and check the booking.
    - Upload a UPI proof as the customer; verify it as the stylist; confirm the booking.
    - Upload a shop logo from an owner account; the file is stored on local disk at `backend/uploads`.
    - Optional build check: `npm run build`.

Local test data stays on your PC. The seed is for test hosts only; do not seed a live site with real users.

---

## Part B. Put the code on GitHub

Render, Railway and Cloudflare Pages deploy from a GitHub repository.

1. Create an empty repository on GitHub (private is fine). Do **not** add a README or `.gitignore`.

2. In the `dukaanhub` folder, check that secrets are ignored. `.gitignore` already lists `.env`,
   `.env.*`, `node_modules`, `dist`, `uploads` and `.pgdata`. Confirm with `git status` that `.env`
   is not shown.

3. Run these commands. Replace `<github-user>` and `<repo>`:

   ```bash
   git init
   git add .
   git commit -m "Initial DukaanHub commit"
   git branch -M main
   git remote add origin https://github.com/<github-user>/<repo>.git
   git push -u origin main
   ```

   If `git remote add` says the remote exists, use `git remote set-url origin ...`.
   Use a GitHub **personal access token** as the password, not your account password
   (GitHub > Settings > Developer settings > Personal access tokens, scope `repo`).

4. Check on GitHub that `.env` is **not** in the repository. If it is, delete it and rotate every
   secret in it.

Keep these files in the repository: `package.json`, `package-lock.json`, `frontend/`,
`backend/`, and `frontend/public/_worker.js`, `_headers`, `_redirects`. The hosted builds use them.

---

## Part C. Database: Neon Free Postgres

1. Create a free account at neon.com (no card).
2. **New Project**: name `dukaanhub`, pick the region closest to your users
   (for India, Mumbai or Singapore), keep the default Postgres version.
3. In the project, open **Connect** and copy the connection string. Use the **direct** host
   (the host without `-pooler`) and keep `?sslmode=require`:

   ```
   postgresql://USER:PASSWORD@ep-xxxx.us-east-1.aws.neon.tech/dukaanhub?sslmode=require
   ```

   If you choose the pooled host (with `-pooler`), append `&pgbouncer=true`.
   Use the direct host for migrations.

4. Keep the string for the API variable `DATABASE_URL` (Part E).

5. Free plan facts (December 2026):
   - 1 GB Postgres storage per project, 100 CU-hours of compute per month, 5 GB network transfer.
   - Compute **scales to zero after 5 minutes** without queries and wakes on the next query.
     Data stays. The first request after sleep is a little slower.
   - Instant restore keeps a 6-hour history (capped at 1 GB). You can keep 1 manual snapshot.
   - Neon does **not** pause a project for 7 days of inactivity. Going over a monthly limit
     suspends compute until the next billing period; you are not charged.

6. You do not need to create tables by hand. The API container runs
   `npx prisma migrate deploy` on every start. On the first deploy it creates all tables, including
   salons (`ShopKind.SALON`, `BookingService`, `BookingItem`, booking payment fields).
   PostGIS is not needed.

---

## Part D. File uploads: Supabase Storage

1. Create a free account at supabase.com (no card) and **New project**. Pick a name and region,
   and save the database password in a safe place (the app does not use Supabase's database, only
   its Storage; you still need the password for the Supabase dashboard).
2. Open **Project Settings > API**. Copy:
   - **Project URL**: `https://<project-ref>.supabase.co`
   - **service_role key** (new dashboards may call it the secret key).
     This key bypasses security rules. Keep it on the API server only. Never put it in the
     frontend, GitHub or chat.
3. Go to **Storage > New bucket**. Name it `dukaanhub-uploads` and turn **Public bucket** on.
   If you forget, the API creates the public bucket on the first upload.
4. Keep these API values for Part E:

   ```bash
   STORAGE_DRIVER=supabase
   SUPABASE_URL=https://<project-ref>.supabase.co
   SUPABASE_SERVICE_ROLE_KEY=<service-role-or-secret-key>
   SUPABASE_STORAGE_BUCKET=dukaanhub-uploads
   ```

5. Free plan facts:
   - 1 GB storage, 50 MB maximum upload per file (DukaanHub caps uploads at 5 MB).
   - Uploaded images get a public URL on the Supabase domain.
   - **Pause rule:** Supabase pauses a Free project after **7 days of low database activity**.
     Data is kept. You get a warning email about one week before, and another when it pauses.
     While paused, uploads and image links do not work.
   - To prevent a pause: open the project in the Supabase dashboard at least once a week, or
     right after the warning email. A few dashboard visits or real requests a day count.
   - To restore: open the project in the dashboard and click **Resume project**. You can restore
     a paused project for up to 1 year.

   Store cards, salon logos and payment proofs live here. Visit the Supabase dashboard weekly, or
   move files to a paid plan or another file host later.

---

## Part E. API server: Render Free (recommended) or Railway Free

Both hosts run the existing `backend/Dockerfile`. It builds the API, runs
`npx prisma migrate deploy`, then starts `node dist/index.js`.

### E1. Render Free (recommended)

1. Sign in at render.com with GitHub (no card needed).
2. **New > Web Service > Build and deploy from a Git repository**. Connect GitHub and pick
   your repo.
3. Fill the form:
   - **Name:** `dukaanhub-api` (the URL becomes `https://<name>.onrender.com`)
   - **Region:** same region as Neon if you can
   - **Branch:** `main`
   - **Root Directory:** leave empty
   - **Runtime / Language:** Docker
   - **Dockerfile Path:** `backend/Dockerfile`
   - **Docker Context Directory:** `backend`
   - **Health Check Path:** `/health`
   - **Instance Type:** Free
4. Add **Environment Variables**. Make a JWT secret first:
   `openssl rand -hex 32` (or the Node command in Part A).

   ```bash
   NODE_ENV=production
   PORT=4000
   LOG_LEVEL=info
   JWT_ACCESS_SECRET=<64-char-hex>
   JWT_ACCESS_TTL=15m
   REFRESH_TOKEN_TTL_DAYS=30
   DATABASE_URL=<Neon direct connection string with ?sslmode=require>

   # Set these two to your Cloudflare Pages URL. If you do not have it yet, put a
   # temporary https value and fix it after Part F. No trailing slash.
   CORS_ORIGINS=https://<your-pages-project>.pages.dev
   PUBLIC_WEB_URL=https://<your-pages-project>.pages.dev
   COOKIE_SECURE=true
   TRUST_PROXY=1

   STORAGE_DRIVER=supabase
   SUPABASE_URL=https://<project-ref>.supabase.co
   SUPABASE_SERVICE_ROLE_KEY=<service-role-or-secret-key>
   SUPABASE_STORAGE_BUCKET=dukaanhub-uploads

   EMAIL_PROVIDER=console        # switch to resend later (Part G)
   EMAIL_FROM=DukaanHub <onboarding@resend.dev>
   SUPPORT_EMAIL=support@YOUR-DOMAIN
   RESEND_API_KEY=

   RAZORPAY_KEY_ID=
   RAZORPAY_KEY_SECRET=
   RAZORPAY_WEBHOOK_SECRET=
   SUBSCRIPTION_GRACE_DAYS=7
   API_DOCS_ENABLED=false
   ```

   Optional: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` for browser push.
   Set both VAPID keys or neither.

5. Click **Create Web Service** / **Deploy**. Watch the log until you see
   `DukaanHub API listening on port 4000`.
6. Check the health URL in a browser or with curl:

   ```bash
   curl -f https://<your-api>.onrender.com/health
   curl -f https://<your-api>.onrender.com/api/v1/health
   ```

   Both answer `{"success":true,...}`.
7. Optional demo data on a test host only. Run this from your PC, with the Neon direct URL.
   The runtime image has no seed command; this seeds the remote database directly.

   ```bash
   DATABASE_URL='<Neon direct URL>' SEED_DEMO_PASSWORD='Dukaan@123' npm run db:seed --workspace backend
   ```

   On Windows PowerShell, set `$env:DATABASE_URL="..."` and `$env:SEED_DEMO_PASSWORD="..."` on
   separate lines before the command.

**Startup checks:** in production the API refuses to start when `COOKIE_SECURE=false`,
`CORS_ORIGINS` is empty, has `*` or a plain `http://` origin, `JWT_ACCESS_SECRET` looks like a
placeholder, only one VAPID key is set, `EMAIL_PROVIDER=resend` has no key, `STORAGE_DRIVER=supabase`
has no URL or key, or `PUBLIC_WEB_URL` is plain `http://`. The log names the exact key to fix.

Free behavior: Render spins down a Free web service after **15 minutes without inbound traffic**
and wakes it in about **1 minute** on the next request. Each workspace gets **750 free instance
hours** a month, which covers one service all month. Free instance disks reset on deploy or spin
down, so never use `STORAGE_DRIVER=local` here.

### E2. Railway Free (alternative)

1. Sign in at railway.com with GitHub (no card).
2. **New Project > Deploy from GitHub repo** and pick the repo.
3. Open the service **Settings**:
   - **Root Directory:** `backend` (the Dockerfile uses `backend` as its build context)
   - **Networking > Generate Domain** to get `https://<name>.up.railway.app`
4. Add the same environment variables as in E1 on the **Variables** tab.
5. Deploy, then check `https://<your-api>.up.railway.app/health`.
6. Railway Free gives **$5 of usage credit each month**, 1 project with up to 3 services, at most
   1 vCPU and 0.5 GB RAM per service. Services sleep after **5 to 10 minutes without outbound
   traffic** and wake on the next request. Sleeping uses no compute credit. New accounts also get a
   30-day trial with higher limits.

---

## Part F. Web app and proxy: Cloudflare Pages

1. Sign in at dash.cloudflare.com (no card).
2. Open **Workers & Pages > Create > Pages > Connect to Git**. Connect GitHub and pick your repo.
3. Enter a **project name**, for example `dukaanhub`. Your site URL will be
   `https://dukaanhub.pages.dev` (Cloudflare adds a suffix if the name is taken).
4. Build settings:
   - **Framework preset:** None
   - **Build command:**
     `npm ci --workspace frontend && npm run build --workspace frontend`
   - **Build output directory:** `frontend/dist`
   - **Root directory:** leave empty (the repo root)
5. Add **Environment variables** (Production):

   ```bash
   API_ORIGIN=https://<your-api>.onrender.com
   VITE_API_URL=/api/v1
   NODE_VERSION=20
   ```

   `API_ORIGIN` is read at request time by `frontend/public/_worker.js`. It must be the API base
   URL with no `/api` suffix and no trailing slash.
6. Click **Save and Deploy**. The first build takes 1 to 3 minutes. Open
   `https://<your-pages-project>.pages.dev`.

   How the proxy works: the worker sends `/api/*`, `/socket.io/*`, `/uploads/*`, `/store/*`,
   `/sitemap.xml` and `/robots.txt` to `API_ORIGIN`, and serves `index.html` for app routes such as
   `/salons` or `/dashboard`. The browser sees one origin, so the httpOnly refresh cookie and
   WebSockets work without cross-site rules. `_headers` adds security and cache headers.
   `_redirects` has no catch-all on purpose; do not add one.

7. **Close the loop.** Go back to Render or Railway and set these API variables to the exact Pages
   URL (no trailing slash):

   ```bash
   CORS_ORIGINS=https://<your-pages-project>.pages.dev
   PUBLIC_WEB_URL=https://<your-pages-project>.pages.dev
   ```

   Save and let the API redeploy or restart. If you created the API before the Pages project,
   this step replaces the temporary values from E1.

8. When you change a Pages environment variable (for example `API_ORIGIN`), trigger a new
   deployment: **Deployments > Retry deployment**, or push any commit. The running worker uses the
   old value until a new deploy.

9. **Custom domain (optional):**
   - Pages project > **Custom domains > Set up a custom domain**, enter `YOUR-DOMAIN`.
   - If the domain uses Cloudflare DNS, Cloudflare adds the record. Otherwise add the CNAME that
     Cloudflare shows at your DNS provider.
   - Wait for the status **Active**.
   - On Render or Railway, set `CORS_ORIGINS=https://YOUR-DOMAIN` (add it next to the pages.dev
     origin if you still use that) and `PUBLIC_WEB_URL=https://YOUR-DOMAIN`. Redeploy the API.
   - Use `https://YOUR-DOMAIN` for the Resend and Razorpay steps too.

10. Preview deployments (branches other than `main`) get their own URLs. If you use them, add each
    preview origin to `CORS_ORIGINS` or set a separate preview API. For the simple setup, deploy
    only from `main`.

---

## Part G. Email: Resend Free for real users

`EMAIL_PROVIDER=console` only writes messages and links to the API log. Use it for a private test.
For real users, use **Resend Free**: 3,000 emails a month, 100 a day, no card.

Needed API variables:

| Key | Value |
| --- | --- |
| `EMAIL_PROVIDER` | `resend` |
| `RESEND_API_KEY` | API key from resend.com > **API Keys**, starts with `re_` |
| `EMAIL_FROM` | `DukaanHub <no-reply@YOUR-DOMAIN>`, on the verified domain |
| `SUPPORT_EMAIL` | Address shown on the Contact and legal pages |
| `PUBLIC_WEB_URL` | Real `https://` web address; reset and verify links use it |

Steps:

1. Create a free account at resend.com.
2. **Domains > Add Domain** and enter your domain. With Cloudflare DNS you can use
   **Sign in to Cloudflare** to add the records automatically.
3. Add the DNS records Resend shows (MX, TXT for SPF, and TXT or CNAME for DKIM). Copy the values
   exactly. On Cloudflare DNS, set any `CNAME` record to **DNS only** (grey cloud, no proxy), or
   verification will not complete.
4. Wait for the status **Verified**. This often takes about 15 minutes, but can take up to
   72 hours. Check public records at dns.email, and use **Restart verification** if it stays
   pending. Add a DMARC record after verification (Resend shows one).
5. Create an API key with **Sending access** and copy it. Keep it on the API server only.
6. Add `EMAIL_PROVIDER=resend`, `RESEND_API_KEY`, `EMAIL_FROM`, `SUPPORT_EMAIL` and
   `PUBLIC_WEB_URL` to the API host, then redeploy or restart.
7. Register with your own address and request a password reset. The email should arrive, and the
   Resend dashboard should show **Delivered**. Check the spam folder too.

The default sender `onboarding@resend.dev` only sends to the email address of your own Resend
account. Other recipients get a 403 error. For real users, always set `EMAIL_FROM` to an address on
the verified domain. If a send fails, the API logs `email.send_failed`; the main action (sign-up,
reset request, checkout) still completes.

---

## Part H. Razorpay plan payments (kept as it is)

- Owner plan page still opens Razorpay Checkout (UPI only).
- In the Razorpay dashboard, set the webhook URL to
  `https://<your-pages-project>.pages.dev/api/v1/subscription/razorpay/webhook` (or
  `https://YOUR-DOMAIN/api/v1/subscription/razorpay/webhook` after a custom domain), events
  `payment.captured` and `order.paid`, and copy the webhook secret.
- On the API host set `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET`,
  then redeploy or restart. The Pages worker forwards the request body unchanged, so the signature
  check still passes.
- Without keys, the plan page shows the existing "not set up" note; nothing else changes.
- Shop orders stay manual UPI. Salons can choose "pay at the salon" or "send UPI proof first".
  The proof image goes to Supabase Storage and the owner verifies it in the salon dashboard. No
  gateway keys are needed for either mode.

---

## Part I. Verify the live site

Run these checks after Parts C to H:

```bash
curl -f https://<your-api>.onrender.com/health
curl -f https://<your-pages-project>.pages.dev/api/v1/subscription/plans
curl -f https://<your-pages-project>.pages.dev/robots.txt
curl -f https://<your-pages-project>.pages.dev/sitemap.xml
```

Then in a browser on the Pages URL:

1. Register and sign in; reload the page; you stay signed in (cookie works through the same origin).
2. Upload a shop logo; the image URL starts with `https://<project-ref>.supabase.co/storage/v1/object/public/`.
3. Open `/salons` and sign in as the owner of a salon (on a seeded test host:
   `stylist@glowsalon.in`). Book two services in one slot, upload a UPI proof, verify it from the
   salon dashboard, then confirm the booking. Also check the "pay at the salon" mode.
4. Open the owner plan page and start one test Razorpay payment.
5. Request a password reset; the email arrives and Resend shows **Delivered**.
6. Open `/store/<shop-slug>` and `/store/<salon-slug>` and check the page loads with the shop or
   salon name in the title.

---

## Part J. Update the live site

1. Change code on your PC, run the local checks (`npm run build`, and `npm test` for API changes).
2. Commit and push to `main`:

   ```bash
   git add .
   git commit -m "Your change"
   git push
   ```

3. Render or Railway rebuilds the API and runs `npx prisma migrate deploy` on start. Cloudflare
   Pages rebuilds the web app.
4. New database changes: create a migration locally with
   `npm run db:migrate --workspace backend`, commit it, and push. Never edit a migration that
   already ran on the live database.
5. New environment variable: add it in the host dashboard, then redeploy that service.

---

## Part K. Backups

- **Database (Neon):** Free includes a 6-hour instant restore and 1 manual snapshot. For a longer
  backup, dump the database from your PC and keep the file safe:

  ```bash
  pg_dump "<Neon direct connection string>" | gzip > dukaanhub-$(date +%F).sql.gz
  ```

  Restore:

  ```bash
  gunzip -c dukaanhub-YYYY-MM-DD.sql.gz | psql "<Neon direct connection string>"
  ```

- **Uploads (Supabase Storage):** free plan has no automatic backup. Download the
  `dukaanhub-uploads` bucket files now and then from the Supabase dashboard, or copy them to
  another place. Database dumps do not include files.

Test one restore before you trust the backups.

---

## Part L. Free limits, sleep and pause

| Service | Free behavior that matters |
| --- | --- |
| Cloudflare Pages | Always answers; static files and the worker do not sleep. Free build and request limits apply. |
| Render Free | Spins down after 15 minutes without inbound traffic; wakes in about 1 minute. 750 free instance hours a month. |
| Railway Free | $5 usage credit a month; sleeps after 5–10 minutes without outbound traffic; wakes on the next request. |
| Neon Free | Compute scales to zero after 5 minutes; data stays; wakes on the next query; no 7-day pause. 1 GB storage, 100 CU-hours a month. |
| Supabase Free | Pauses after 7 days of low database activity; data stays; resume in the dashboard within 1 year. 1 GB storage. |
| Resend Free | 3,000 emails a month, 100 a day. |
| Razorpay | Not free: normal payment fees. Optional at first. |

- **Sleep is normal.** The first request after idle can take a few seconds to a minute. The app
  wakes on request; data is safe on Neon and Supabase.
- **Keep-alive (optional).** If a slow first load matters, a free uptime service
  (for example cron-job.org or UptimeRobot) can call `https://<your-api>.onrender.com/health`
  every 10 to 14 minutes. This keeps one Render Free service awake within its 750 hours.
  Do not use a ping as a Supabase fix: visit the Supabase dashboard once a week instead.
- **Files:** do not use `STORAGE_DRIVER=local` on Render or Railway Free; the disk resets on
  restart or deploy.
- **Database host:** do not use Render's free Postgres; it expires after 30 days. Neon Free does
  not.
- **Emails:** `console` is the local default and writes messages to the API log only. Resend Free
  (no card) is the option for real users (Part G).
- **Custom domain + cookies:** keep the web app and API under the same site (through the Pages
  proxy) so the refresh cookie stays first-party.

---

## Part M. Common problems

| Problem | Cause and fix |
| --- | --- |
| Page shows `API_ORIGIN is not set in this Cloudflare Pages project.` | Add `API_ORIGIN` in Pages environment variables, then trigger a new deploy. |
| API exits at start with `[env] Invalid environment configuration` or `[env] Unsafe production configuration` | A required or invalid value is missing in the API host variables. The log names the key. Fix it and redeploy. |
| Build fails on Cloudflare Pages | Root directory must be empty (repo root). Check `package-lock.json` is committed and Node is 20 (`NODE_VERSION=20`). |
| Login works, then the app logs out at once | `CORS_ORIGINS` or `PUBLIC_WEB_URL` does not match the exact Pages URL (no trailing slash, `https://`), or the API was not redeployed after the change. |
| API health fails | Check Render or Railway logs for database errors (`P1001` means Neon URL or password is wrong) or a missing variable. |
| Uploads fail or images do not load | Check `STORAGE_DRIVER=supabase` and the three Supabase values. If the Supabase project is paused, open it in the Supabase dashboard and click **Resume project**. |
| Images fail only sometimes after deploy | The API restarted with `STORAGE_DRIVER=local`. Set `supabase` and redeploy. |
| Email not arriving | Resend domain not **Verified**, or `EMAIL_FROM` uses `onboarding@resend.dev` for another recipient. Check the API log for `email.send_failed`. |
| Plan page says online payments are not set up | `RAZORPAY_KEY_ID` or `RAZORPAY_KEY_SECRET` is missing on the API host. Restart or redeploy after adding them. |
| Salons or shops are missing from the public list | Admin approval and an active plan are required. Sign in as `admin@dukaanhub.com` (seeded test host) and approve the shop or salon, then activate a plan. |
| Demo seed fails on the hosted API | Use the PC command in E1 step 7 with the Neon direct URL. Do not run `npx prisma db seed` in the API container. |

---

## Part N. Security checklist before real users

- [ ] `.env` is not on GitHub; all secrets are new values, not the dummy ones.
- [ ] `JWT_ACCESS_SECRET` is a long random value, different from your local one.
- [ ] `SUPABASE_SERVICE_ROLE_KEY` is only on the API host, never in the frontend or GitHub.
- [ ] `COOKIE_SECURE=true`, HTTPS only, `CORS_ORIGINS` has only your real https web origins.
- [ ] `API_DOCS_ENABLED=false`.
- [ ] `PUBLIC_WEB_URL` is your real `https://` web address.
- [ ] Demo accounts removed or their passwords changed. Do not keep seeded demo data on a live site
      with real users.
- [ ] Email domain verified in Resend; one real password reset tested.
- [ ] Razorpay webhook secret set; one test plan payment done.
- [ ] Legal pages (`frontend/src/pages/legal.tsx`) show your real business details.
- [ ] Visited the Supabase dashboard this week (or set a weekly reminder) so the free project
      does not pause.
