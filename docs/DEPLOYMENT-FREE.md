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
   - 1 GB storage, 50 MB maximum upload per file (DukaanHub caps uploads at 1 MB).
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

   Do not type the `< >` brackets from the samples. Replace each placeholder with a real value.
   Do not paste the `#` comments into Render. If the Pages site is not live yet, use a real
   looking address such as `https://dukaanhub.pages.dev` for `CORS_ORIGINS` and `PUBLIC_WEB_URL`.
   Fix both values after Part F. A value with `< >`, an empty value or a missing `https://` stops
   the API at start with `[env] Invalid environment configuration`.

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

This part puts the React web app on Cloudflare Pages. The same Pages project also runs a small
worker that sends API calls to your backend. The browser then sees one address for both, so login
cookies and live updates work with no extra setup. Free plan, no card.

**Before you start, check these items:**

- Your repo is on GitHub and the latest code is pushed (Part B).
- The API is live and `/health` answers `{"success":true,...}` (Part E).
- These files are in the repo and pushed:
  `package.json`, `package-lock.json`, `frontend/package.json`, `frontend/public/_worker.js`,
  `frontend/public/_headers`, `frontend/public/_redirects`.
- You know your API base URL, for example `https://<your-api>.onrender.com`. No `/api` at the end,
  no trailing slash.

### F1. Create the Pages project

1. Sign in at dash.cloudflare.com. Make a free account if you do not have one. No card is asked.
2. In the left menu open **Workers & Pages** and click **Create**.
3. The first screen you see is **Create an app / Set up your application** with tiles such as
   **Start with Hello World!**, **Select a template**, **Upload your static files**. Those tiles
   make a Worker, not a Pages project. Do not pick them. Scroll to the very bottom of that page
   and click the small link **Looking to deploy Pages? Get started** (it can also read
   **Continue to Pages** or **Need to use the legacy Pages workflow? Continue to Pages**).
   If you cannot see it, open this address in the browser bar:
   `https://dash.cloudflare.com/?to=/:account/workers-and-pages/create/pages`
4. On the Pages screen select **Import an existing Git repository** (or **Connect to Git**).
5. Click **Connect GitHub**. Sign in to GitHub and allow Cloudflare to read your repo.
   You can pick **Only select repositories** and choose your DukaanHub repo only.
6. Pick the repo and click **Begin setup**.

### F2. Fill the build settings

1. **Project name:** type a name, for example `dukaanhub`. Your site URL will be
   `https://dukaanhub.pages.dev`. If the name is taken, Cloudflare adds a short suffix. Note your
   real URL from the top of the next screen.
2. **Production branch:** `main` (or your default branch name).
3. **Framework preset:** **None**.
4. **Build command:** paste this exactly, on one line:

   ```bash
   npm ci --workspace frontend && npm run build --workspace frontend
   ```

5. **Build output directory:** `frontend/dist`.
6. **Root directory:** leave empty. It must be the repo root, because the build uses the root
   `package-lock.json`.

### F3. Add the environment variables

On the same page, open **Environment variables** (or add them after the project is made, in
**Settings > Environment variables**). Add these three for **Production**:

| Variable | Value | What it does |
| --- | --- | --- |
| `API_ORIGIN` | `https://<your-api>.onrender.com` | The worker sends API calls to this address. Read at request time. |
| `VITE_API_URL` | `/api/v1` | The web app calls the API on its own address. The worker forwards it. |
| `NODE_VERSION` | `20` | Tells the build to use Node.js 20. |

Rules for `API_ORIGIN`: it is the backend base URL only. No `/api`, no `/api/v1`, no trailing `/`.
A wrong value gives a 500 page with `API_ORIGIN is not set...` or 404 errors on API calls.

### F4. Deploy and read the log

1. Click **Save and Deploy**.
2. The first build takes 1 to 3 minutes. The log shows `npm ci`, then `tsc -b && vite build`, then
   the upload of `dist`.
3. Wait for **Success**. Open the `https://<your-pages-project>.pages.dev` URL.
4. The home page loads. A blue `DukaanHub` header and the login link show. If you see an error
   page, read F8.

What came from the repo: Vite copies `frontend/public/*` into `frontend/dist`. So
`_worker.js` sits at the output root, and Pages runs it in Advanced Mode. `_headers` adds the
security and cache headers. `_redirects` has no catch-all on purpose. Do not add a `/*` rule: it
would run before the worker and hide the API proxy.

### F5. Close the loop with the API

Go back to Render or Railway and set these two variables on the API service to the exact Pages URL.
No trailing slash, keep `https://`:

```bash
CORS_ORIGINS=https://<your-pages-project>.pages.dev
PUBLIC_WEB_URL=https://<your-pages-project>.pages.dev
```

Save and let the API redeploy or restart. If you created the API before the Pages project, this
step replaces the temporary values from E1.

### F6. Check the proxy and the API link

Run these checks from your PC:

```bash
curl -f https://<your-pages-project>.pages.dev/
curl -f https://<your-pages-project>.pages.dev/api/v1/subscription/plans
curl -f https://<your-pages-project>.pages.dev/robots.txt
curl -f https://<your-pages-project>.pages.dev/sitemap.xml
```

All four must answer `200`. Then in a browser on the Pages URL:

1. Register a new account and sign in.
2. Reload the page. You stay signed in. This shows the login cookie works through the proxy.
3. Open `/salons`. The list loads from the API.

### F7. Change a variable or the code later

- **Code change:** push a commit to `main`. Pages builds and deploys it by itself.
- **Environment variable change:** save it, then open **Deployments**, click the three dots on the
  latest deploy and pick **Retry deployment**. The running worker keeps the old value until a new
  deploy finishes.
- **Preview deployments:** branches other than `main` get their own URLs and their own
  environment variables. For the simple setup, deploy only from `main`. If you want previews,
  add each preview origin to `CORS_ORIGINS` on the API, or use a separate test API.

### F8. If Part F fails

| What you see | Cause and fix |
| --- | --- |
| Page says `API_ORIGIN is not set in this Cloudflare Pages project.` | Add `API_ORIGIN` in Pages environment variables, then **Retry deployment** (F7). |
| Build fails on Pages | Root directory is not empty, `package-lock.json` is not committed, or `NODE_VERSION` is missing. Fix and retry. |
| Build log says `Cannot find module` or `vite: not found` | Run the build command from the repo root. It must include `--workspace frontend`. |
| App loads but API calls fail with 404 | `API_ORIGIN` has `/api` or a trailing `/`. Remove it, then retry the deploy. |
| Login works, then the app logs out at once | `CORS_ORIGINS` or `PUBLIC_WEB_URL` does not match the exact Pages URL, or the API was not restarted after the change (F5). |
| API calls fail with a CORS error in the browser console | Same as the row above. The origin must be `https://<your-pages-project>.pages.dev` with no slash at the end. |
| A hard refresh on `/dashboard` gives 404 | `_worker.js` was not uploaded. Check it is in `frontend/public` and pushed, then retry the deploy. |

### F9. Custom domain (optional, later)

You do not need a custom domain to go live. The `pages.dev` URL works. When you have a domain
later:

1. Pages project > **Custom domains > Set up a custom domain**, enter `YOUR-DOMAIN`.
2. Follow the DNS step Cloudflare shows. If the domain is on Cloudflare DNS, Cloudflare adds the
   record for you. Wait for the status **Active**.
3. On Render or Railway, set `CORS_ORIGINS=https://YOUR-DOMAIN` (add it next to the `pages.dev`
   origin while you still use both) and `PUBLIC_WEB_URL=https://YOUR-DOMAIN`. Restart the API.
4. Use `https://YOUR-DOMAIN` for the Resend and Razorpay steps too.

Pages Free gives unlimited bandwidth and requests, 500 builds a month and 1 build at a time. The
static app and the worker do not sleep.

---

## Part G. Email: Resend Free for real users

`EMAIL_PROVIDER=console` only writes the message and its link to the API log. Use it for a private
test. For real users, use **Resend Free**. It costs $0 and needs no card.

Resend Free limits (checked December 2026): **3,000 emails a month, 100 emails a day**, 3 verified
domains. The day limit resets at 00:00 UTC. Each recipient counts as one email.

You need: a domain you own (your GoDaddy domain is fine) and access to its DNS records at the
company that manages its DNS (your registrar or Cloudflare).

What the API uses:

| Key | Value |
| --- | --- |
| `EMAIL_PROVIDER` | `resend` |
| `RESEND_API_KEY` | API key from resend.com > **API Keys**, starts with `re_` |
| `EMAIL_FROM` | `DukaanHub <no-reply@YOUR-DOMAIN>`, on the verified domain |
| `SUPPORT_EMAIL` | Real address shown on the Contact and legal pages, for example `support@YOUR-DOMAIN` |
| `PUBLIC_WEB_URL` | Real `https://` web address of the Pages site; reset and verify links use it |

### G1. Make the Resend account

1. Open `https://resend.com/signup`.
2. Sign up with your email address, or with GitHub or Google. No card is asked.
3. Open the link in the welcome email to confirm your address.
4. You land on the Resend dashboard.

### G2. Add your domain

1. In the left menu open **Domains**, then click **Add Domain**.
2. Type your domain, for example `your-domain.com`. Resend also lets you use a subdomain, for
   example `mail.your-domain.com`. A subdomain keeps app email apart from your normal mailbox.
3. Pick a region near your users (for example Singapore or US East), then click **Add**.
4. Resend opens the **Records** tab of the domain. It shows the records to add: an `MX` record,
   a `TXT` record for SPF, and a `TXT` or `CNAME` record for DKIM.

### G3. Add the DNS records and verify

Pick the way that fits your DNS:

- **DNS is on Cloudflare:** on the Resend domain page click **Sign in to Cloudflare**. Allow Resend
  to add the records. The domain verifies in a few minutes.
- **Any other DNS host (including your registrar's DNS panel):** copy each record from Resend into
  the DNS panel of your domain. Use the exact type, name and value. Keep the whole value, it is
  long. If the record is a `CNAME` and your DNS is on Cloudflare, set it to **DNS only** (grey
  cloud), or verification does not complete.

Then:

1. Wait until the domain status in Resend is **Verified**. This often takes about 15 minutes, but
   it can take up to 72 hours.
2. If the status stays pending, click **Restart verification**. To check a record, use a public DNS
   lookup site such as `dns.email`.
3. After verification, add the DMARC record Resend shows. It helps mail reach the inbox.

Do not send from the domain before it is **Verified**.

### G4. Create the API key

1. In the left menu open **API Keys**, then click **Create API Key**.
2. **Name:** type `dukaanhub-api`.
3. **Permission:** pick **Sending access**.
4. **Domain:** pick your verified domain, so the key can only send from it.
5. Click **Add** / **Create**. Copy the key now. It starts with `re_` and Resend shows it only once.
6. Keep the key on the Render API server only. Do not put it in the frontend or in GitHub.

### G5. Set the API variables and redeploy

1. Open your `dukaanhub-api` service on Render, then **Environment**.
2. Change or add these values:

   ```bash
   EMAIL_PROVIDER=resend
   RESEND_API_KEY=re_your_key_here
   EMAIL_FROM=DukaanHub <no-reply@YOUR-DOMAIN>
   SUPPORT_EMAIL=support@YOUR-DOMAIN
   PUBLIC_WEB_URL=https://<your-pages-project>.pages.dev
   ```

   Replace `YOUR-DOMAIN` with your verified domain. `no-reply@YOUR-DOMAIN` can be any address on
   that domain. You do not need to create a mailbox for it. Do not add quotes or `#` comments.
3. Click **Save Changes**, then **Manual Deploy > Deploy latest commit**.
4. Watch the log. The API stops at start with `RESEND_API_KEY is required when
   EMAIL_PROVIDER=resend` if the key is empty. Wait for `DukaanHub API listening on port 4000`.

### G6. Test the email

1. Open your Pages site. Use **Forgot password** with your own email address. The API sends a
   reset link that starts with `PUBLIC_WEB_URL`.
2. Check your inbox. The sender is `DukaanHub <no-reply@YOUR-DOMAIN>`. Check the spam folder too.
3. In Resend open **Emails**. The message should show **Delivered**. **Bounced** or **Failed** means
   a sender or DNS problem.
4. Also try the link in the email. It must open the reset page on your Pages site. If it opens
   `localhost`, fix `PUBLIC_WEB_URL` in Render and redeploy.

Quick test before your domain is verified: keep `EMAIL_FROM=DukaanHub <onboarding@resend.dev>` and
put your Resend account email address in the app. That sender only delivers to your own Resend
account email. Other recipients get a 403 error. Do not use it for real users.

If a send fails, the API logs `email.send_failed` and keeps going. The main action (sign-up, reset
request, checkout) still completes.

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
