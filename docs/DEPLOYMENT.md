# Deployment: Netlify + Oracle VM with Docker

> Free cloud hosting with no payment card is in [DEPLOYMENT-FREE.md](DEPLOYMENT-FREE.md). That guide
> has the full step-by-step setup and hosting process (Cloudflare Pages + Render or Railway + Neon +
> Supabase Storage). This guide stays for the Oracle/Netlify setup. Salons work the same way on both
> setups: the migrations add the salon tables and the uploads use the same file storage.

This guide hosts DukaanHub with:

- **Frontend** on Netlify at `https://YOUR-DOMAIN`.
- **API, PostgreSQL and MinIO** on one Oracle Cloud VM, in Docker.
- **Host Nginx** on the VM for TLS: `https://api.YOUR-DOMAIN` and `https://files.YOUR-DOMAIN`.
- **GitHub** for the code and updates.

No Render, no Docker Desktop. The VM runs **Docker Engine** (the free Linux command-line
Docker). Images for PostgreSQL, MinIO and Nginx come from **Docker Hub**. Your own API image is
built on the VM from source, so you do not need a Docker Hub account.

Replace every value in `<angle brackets>` and every `YOUR-DOMAIN` before you run a command.

```
Browser
  |-- https://YOUR-DOMAIN --------> Netlify (built React app)
  |-- https://api.YOUR-DOMAIN ----> VM Nginx -> 127.0.0.1:4000 (api container)
  |                                   api container -> db container (PostgreSQL)
  |                                   api container -> minio container (files)
  '-- https://files.YOUR-DOMAIN --> VM Nginx -> 127.0.0.1:9000 (minio container)
```

---

## 0. What you need first

1. A domain name.
2. A GitHub account.
3. A Netlify account.
4. An Oracle Cloud account.
5. Needed for real users, both free to start: a Resend account (email) and a Razorpay account
   (subscription payments). Console email is for local tests only. The app starts without them.

### Oracle VM choice

Use **Ubuntu 22.04 or 24.04** and the **VM.Standard.A1.Flex** shape (ARM, Always Free up to
4 OCPU / 24 GB RAM). If you pick the x86 **VM.Standard.E2.1.Micro** (1 GB RAM), add 2 GB of swap
before you build, or the Docker build can run out of memory.

Minimum disk: 50 GB.

### Try the app on your PC first

Before you rent a server, run the app locally and test it. Use Node.js 20 or newer, then in the
`dukaanhub` folder:

```bash
cp .env.example .env            # set DATABASE_URL and JWT_ACCESS_SECRET (openssl rand -hex 32)
npm install
npm run dev:db --workspace backend   # bundled database on port 55432 (keep this terminal open)
# or: docker compose up -d db  (then use port 5432 in DATABASE_URL)
npm run db:deploy --workspace backend
npm run db:seed --workspace backend  # optional demo data
npm run dev:api                      # API on http://localhost:4000
npm run dev:web                      # web app on http://localhost:3001
```

Open `http://localhost:3001`. Seed demo accounts (password `Dukaan@123`):

| Role | Email |
| --- | --- |
| Super admin | `admin@dukaanhub.com` |
| Shop owner | `owner@royalfashion.in` |
| Doctor / clinic owner | `doctor@sunriseclinic.in` |
| Stylist / salon owner | `stylist@glowsalon.in` |
| Customer | `customer@example.com` |

`npm run db:deploy` applies every committed migration, including the salon migration
`20261223120000_salons_services_booking_payments` (services, booking items, booking payment fields).
With `NODE_ENV=development`, CORS accepts any origin, so preview hosts and tunnels work.
The free guide has the same local steps in Part A and the full hosting steps after that.

### DNS records to plan

| Name | Type | Points to |
| --- | --- | --- |
| `api` | A | VM public IPv4 |
| `files` | A | VM public IPv4 |
| root `@` and `www` | as Netlify tells you | Netlify |

Set the VM records after you create the VM. Set the root records when you add the domain in
Netlify (step 7).

---

## 1. Put the code on GitHub

Do this on your PC, inside the project folder (`C:\Users\win10\OneDrive\Desktop\DukanHub\dukaanhub`).

1. Check that secrets are not tracked. Open `.gitignore` and confirm it contains `.env`,
   `node_modules`, `dist`, `uploads`, `.pgdata`. The `backend/.env` file and the root `.env`
   file with local values must stay off GitHub.
2. Create an empty repository on GitHub. Do not add a README or `.gitignore` there.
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
   For the password, use a GitHub **personal access token**, not your account password
   (GitHub > Settings > Developer settings > Personal access tokens > Tokens (classic), scope `repo`).

4. Confirm on GitHub that `backend/.env` and the root `.env` are **not** in the repository.
   If they are, delete them from the repo and rotate every secret.

The VM will pull this repository with `git clone`.

---

## 2. Create the Oracle VM and open ports

1. Oracle Cloud console > **Compute > Instances > Create instance**.
2. Image: **Ubuntu 24.04** (or 22.04). Shape: **VM.Standard.A1.Flex**, 1 OCPU / 6 GB is enough
   to start.
3. Add your SSH public key. Download the private key.
4. Create the instance and note its **public IPv4 address**.
5. Open the web ports in the **VCN Security List** (Networking > VCN > Security Lists > Default
   Security List > Add Ingress Rules):
   - Source `0.0.0.0/0`, TCP, destination port `80`
   - Source `0.0.0.0/0`, TCP, destination port `443`
   - Keep port `22` open for SSH.
6. Ubuntu on Oracle also has a local firewall. After you log in (step 3), allow the ports:

   ```bash
   sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
   sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
   sudo netfilter-persistent save
   ```

   If `netfilter-persistent` is missing: `sudo apt-get install -y iptables-persistent`.

7. Point DNS `api.YOUR-DOMAIN` and `files.YOUR-DOMAIN` at the VM's public IPv4 (A records).
   Wait until `ping api.YOUR-DOMAIN` shows the VM IP.

---

## 3. Log in to the VM

On Windows PowerShell, from the folder with your private key:

```bash
ssh -i <path-to-key>.key ubuntu@<VM-PUBLIC-IP>
```

If SSH refuses the key on Windows, run `icacls <keyfile> /inheritance:r /grant:r "%USERNAME%:R"`
first.

Update the system:

```bash
sudo apt-get update && sudo apt-get upgrade -y
```

### Add swap (needed on a 1 GB VM)

```bash
sudo fallocate -l 2G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
free -h
```

---

## 4. Install Docker Engine and Compose

Use Docker's own repository. Do not use `apt install docker.io` (old version) and do not install
Docker Desktop on the server.

```bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo systemctl enable --now docker
sudo usermod -aG docker $USER
newgrp docker
```

Check it works:

```bash
docker run --rm hello-world
docker compose version
```

Log out and back in once, so the `docker` group applies to new shells.

---

## 5. Put the code on the VM and set production values

```bash
cd /home/ubuntu
git clone https://github.com/<github-user>/<repo>.git dukaanhub
cd dukaanhub
```

### 5.1 Make secrets

```bash
openssl rand -hex 32   # JWT_ACCESS_SECRET
openssl rand -hex 24   # POSTGRES_PASSWORD
openssl rand -hex 24   # MINIO_ROOT_PASSWORD
```

Keep the outputs. Do not paste them into GitHub or chat.

### 5.2 Create the server `.env`

```bash
nano .env
```

Use this template and fill in your values:

```bash
NODE_ENV=production
PORT=4000
LOG_LEVEL=info

# Docker Compose database. Strong password from above.
POSTGRES_USER=dukaanhub
POSTGRES_PASSWORD=<postgres-password>
POSTGRES_DB=dukaanhub

# Login secrets.
JWT_ACCESS_SECRET=<64-char-hex-from-openssl>
JWT_ACCESS_TTL=15m
REFRESH_TOKEN_TTL_DAYS=30

# Frontend origins. Must be https and exact, no trailing slash.
CORS_ORIGINS=https://YOUR-DOMAIN,https://www.YOUR-DOMAIN
COOKIE_SECURE=true
TRUST_PROXY=1

# Rate limits
RATE_LIMIT_WINDOW_MS=900000
RATE_LIMIT_MAX=400
AUTH_RATE_LIMIT_MAX=30

# Storage: MinIO behind files.YOUR-DOMAIN.
STORAGE_DRIVER=minio
MINIO_ROOT_USER=dukaanhub
MINIO_ROOT_PASSWORD=<minio-password>
MINIO_ENDPOINT=minio
MINIO_PORT=9000
MINIO_USE_SSL=false
MINIO_BUCKET=dukaanhub-uploads
MINIO_PUBLIC_URL=https://files.YOUR-DOMAIN

# Public web address used in emails, sitemap and share links.
PUBLIC_WEB_URL=https://YOUR-DOMAIN

# Email. console (default) logs links for local tests; resend sends real mail (Resend Free).
EMAIL_PROVIDER=console
RESEND_API_KEY=
EMAIL_FROM=DukaanHub <no-reply@YOUR-DOMAIN>
SUPPORT_EMAIL=support@YOUR-DOMAIN

# Subscription payments (optional at first).
RAZORPAY_KEY_ID=
RAZORPAY_KEY_SECRET=
RAZORPAY_WEBHOOK_SECRET=
SUBSCRIPTION_GRACE_DAYS=7

# Keep API docs off on the public host.
API_DOCS_ENABLED=false

# Browser push (optional).
VAPID_PUBLIC_KEY=
VAPID_PRIVATE_KEY=
VAPID_SUBJECT=mailto:hello@YOUR-DOMAIN
```

Save with `Ctrl+O`, `Enter`, then `Ctrl+X`.

Lock the file:

```bash
chmod 600 .env
```

Production checks: the API refuses to start if `JWT_ACCESS_SECRET` is short or a placeholder,
if `CORS_ORIGINS` has plain `http://` or `*`, or if `EMAIL_PROVIDER=resend` has no key.

### 5.3 Build and start

Start the database, API and MinIO. The `web` container is not needed when Netlify serves the
frontend, so leave it stopped to save memory:

```bash
docker compose up -d --build db api minio minio-init
```

The API container runs `prisma migrate deploy` on start. Check the logs:

```bash
docker compose ps
docker compose logs -f api
```

Wait for the API to answer:

```bash
curl -f http://127.0.0.1:4000/api/v1/health
```

### 5.4 Optional: demo data

Only for a test host. The seed prints the demo password from `SEED_DEMO_PASSWORD` (default
`Dukaan@123`). It adds two shops, a clinic, a salon (`stylist@glowsalon.in`) and a customer
account. Skip this on a host with real users.

```bash
docker compose exec -e SEED_DEMO_PASSWORD='<demo-password>' api npx --yes tsx prisma/seed.ts
```

Note: `npx prisma db seed` does not work in the runtime image because `tsx` is not installed
there. The command above downloads `tsx` once.

### 5.5 Optional: spatial SQL

```bash
docker compose exec api npx --yes tsx prisma/sql/apply-spatial.ts
```

---

## 6. Host Nginx and HTTPS

These files are in the repository:

- `nginx/api.conf` for `api.YOUR-DOMAIN`
- `nginx/files.conf` for `files.YOUR-DOMAIN`

Edit the domain in each copy, install them, then get certificates.

```bash
sudo apt-get install -y nginx certbot python3-certbot-nginx
sudo cp nginx/api.conf /etc/nginx/sites-available/dukaanhub-api
sudo cp nginx/files.conf /etc/nginx/sites-available/dukaanhub-files
sudo ln -s /etc/nginx/sites-available/dukaanhub-api /etc/nginx/sites-enabled/dukaanhub-api
sudo ln -s /etc/nginx/sites-available/dukaanhub-files /etc/nginx/sites-enabled/dukaanhub-files
sudo rm -f /etc/nginx/sites-enabled/default
sudo nano /etc/nginx/sites-available/dukaanhub-api    # replace api.YOUR-DOMAIN
sudo nano /etc/nginx/sites-available/dukaanhub-files  # replace files.YOUR-DOMAIN
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d api.YOUR-DOMAIN -d files.YOUR-DOMAIN --redirect
```

Certbot adds the TLS blocks and the HTTP-to-HTTPS redirect. Renewal is automatic.

Check:

```bash
curl -f https://api.YOUR-DOMAIN/api/v1/health
curl -I https://files.YOUR-DOMAIN
```

The MinIO console stays private on port 9001. Open it through an SSH tunnel when you need it:

```bash
ssh -L 9001:localhost:9001 ubuntu@<VM-PUBLIC-IP>
```

Then browse `http://localhost:9001`.

---

## 7. Frontend on Netlify

Before you deploy, replace `api.YOUR-DOMAIN` in two files, then commit and push:

- `frontend/public/_redirects`
- `frontend/public/_headers`

```bash
grep -rn "api.YOUR-DOMAIN" frontend/public
```

In `_headers`, the CSP `connect-src` must list `https://api.YOUR-DOMAIN` and
`wss://api.YOUR-DOMAIN`.

1. Netlify > **Add new site > Import an existing project > GitHub** and pick the repository.
2. Build settings:
   - **Base directory:** leave empty (the repo root).
   - **Build command:** `npm ci --workspace frontend && npm run build --workspace frontend`
   - **Publish directory:** `frontend/dist`
3. **Site configuration > Environment variables**, add:
   - `VITE_API_URL` = `https://api.YOUR-DOMAIN/api/v1`
4. Deploy. Then **Domain management > Add a domain** and follow Netlify's DNS instructions for
   your root and `www` names.
5. After the site is live, go back to the server `.env` and confirm
   `CORS_ORIGINS=https://YOUR-DOMAIN,https://www.YOUR-DOMAIN`, `PUBLIC_WEB_URL=https://YOUR-DOMAIN`,
   then restart the API:

   ```bash
   docker compose up -d api
   ```

6. If Netlify serves the site under a temporary `*.netlify.app` name too, add that origin to
   `CORS_ORIGINS` while you test, then remove it before launch.

Every frontend change needs a new Netlify deploy (push to GitHub). Every API change needs
`git pull` and a rebuild on the VM (step 10).

---

## 8. Optional services

### Email with Resend (free for real users)

`EMAIL_PROVIDER=console` (the local default) only writes messages to the API log. For real password
reset and verification mail, use Resend Free: 3,000 emails a month, 100 a day, no card.

Needed env keys:

| Key | Value |
| --- | --- |
| `EMAIL_PROVIDER` | `resend` |
| `RESEND_API_KEY` | API key from Resend > **API Keys**, starts with `re_` |
| `EMAIL_FROM` | `DukaanHub <no-reply@YOUR-DOMAIN>`, on the verified domain |
| `SUPPORT_EMAIL` | `support@YOUR-DOMAIN` |
| `PUBLIC_WEB_URL` | Your real `https://YOUR-DOMAIN`; reset and verify links use it |

1. Resend > **Domains > Add domain**, enter your domain, then add the DNS records it shows
   (MX, TXT for SPF, and TXT or CNAME for DKIM). Copy the values exactly; on Cloudflare DNS, set
   `CNAME` records to **DNS only** (no proxy).
2. Wait for status **Verified**. This often takes about 15 minutes, but can take up to 72 hours.
   Check records at dns.email and use **Restart verification** if it stays pending. Add a DMARC
   record after verification.
3. Create an API key with **Sending access**.
4. On the VM, edit `.env`:

   ```bash
   EMAIL_PROVIDER=resend
   RESEND_API_KEY=re_xxxxxxxx
   EMAIL_FROM=DukaanHub <no-reply@YOUR-DOMAIN>
   SUPPORT_EMAIL=support@YOUR-DOMAIN
   ```

5. Restart: `docker compose up -d api`. Test one password reset and check that Resend shows it as
   Delivered. The default sender `onboarding@resend.dev` only sends to your own Resend account
   email, so real users need `EMAIL_FROM` on your verified domain.

### Razorpay subscriptions

1. Razorpay Dashboard > Account & Settings > API Keys: copy the key id and secret into `.env`.
2. Account & Settings > Webhooks: URL
   `https://api.YOUR-DOMAIN/api/v1/subscription/razorpay/webhook`, events `payment.captured` and
   `order.paid`, and set a webhook secret.
3. Put the secret in `.env` as `RAZORPAY_WEBHOOK_SECRET`.
4. Restart: `docker compose up -d api`.

Shop order payments are manual UPI. They need no gateway keys.

### Browser push (optional)

```bash
node -e "console.log(require('web-push').generateVAPIDKeys())"
```

Put the two keys in `.env` as `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY`, then restart the API.
Set both or neither; the API refuses a half-set pair.

---

## 9. Verify the live site

Run these checks after DNS and Netlify are ready:

```bash
curl -f https://api.YOUR-DOMAIN/api/v1/health
curl -f https://YOUR-DOMAIN
curl -f https://YOUR-DOMAIN/robots.txt
curl -f https://YOUR-DOMAIN/sitemap.xml
```

Then in a browser:

1. Register a shop. Check the email link (console mode: `docker compose logs -f api`).
2. Upload a shop logo. Open the image URL: it must start with `https://files.YOUR-DOMAIN/`.
3. Place a test order and confirm the owner sees live updates and a notification.
4. Sign in as owner, open the dashboard, and confirm real-time updates (green socket state).
5. On a seeded test host, open `/salons`. Pick the demo salon, choose two or more services in one
   slot, upload a UPI proof, verify it from the Salon dashboard, then confirm the booking.
6. Test the password reset link. It must point at `https://YOUR-DOMAIN`, not localhost.

---

## 10. Update the app

```bash
cd /home/ubuntu/dukaanhub
git pull
docker compose up -d --build db api minio minio-init
docker compose logs -f api
```

Migrations run in the new API container. Never edit a migration that already ran; add a new one.

For the frontend, push to GitHub and let Netlify deploy.

---

## 11. Backups

Run a dump and keep it outside the repository:

```bash
mkdir -p /home/ubuntu/backups
docker compose exec -T db pg_dump -U dukaanhub dukaanhub | gzip > /home/ubuntu/backups/dukaanhub-$(date +%F).sql.gz
```

Daily backup with cron:

```bash
crontab -e
```

Add one line:

```cron
15 2 * * * cd /home/ubuntu/dukaanhub && docker compose exec -T db pg_dump -U dukaanhub dukaanhub | gzip > /home/ubuntu/backups/dukaanhub-$(date +\%F).sql.gz
```

Restore:

```bash
gunzip -c /home/ubuntu/backups/dukaanhub-YYYY-MM-DD.sql.gz | docker compose exec -T db psql -U dukaanhub dukaanhub
```

Back up uploads too, or keep them in MinIO's volume. MinIO data lives in the `dukaanhub_minio-data`
Docker volume. Copy it with:

```bash
docker run --rm -v dukaanhub_minio-data:/data -v /home/ubuntu/backups:/backup alpine tar czf /backup/minio-$(date +%F).tar.gz -C /data .
```

Test a restore once before you trust the backups.

---

## 12. Logs and health

```bash
docker compose ps
docker compose logs -f api
docker compose logs -f db
docker compose logs -f minio
curl -f https://api.YOUR-DOMAIN/api/v1/health
```

---

## 13. Security checklist before real users

- [ ] `POSTGRES_PASSWORD`, `MINIO_ROOT_PASSWORD` and `JWT_ACCESS_SECRET` are long random values.
- [ ] `.env` is not on GitHub and not shared.
- [ ] `COOKIE_SECURE=true`, HTTPS only, `CORS_ORIGINS` has only https web origins.
- [ ] `API_DOCS_ENABLED=false`.
- [ ] `PUBLIC_WEB_URL` is `https://YOUR-DOMAIN`.
- [ ] Database and MinIO ports are not open in the Oracle Security List (only 80, 443, 22).
- [ ] Demo accounts removed or their passwords changed. Do not seed a production database.
- [ ] Daily backups run and one restore was tested.
- [ ] Legal pages (`frontend/src/pages/legal.tsx`) show your real business details.
- [ ] `api.YOUR-DOMAIN` placeholders are gone from `_redirects` and `_headers`.
- [ ] `VITE_API_URL` in Netlify points at the real API.
- [ ] Email domain verified in Resend; one real reset link tested.
- [ ] Razorpay webhook secret set; one test plan payment done.

---

## 14. Common problems

| Problem | Cause and fix |
| --- | --- |
| `P1001: Can't reach database server` | Database not up yet. `docker compose logs db`; wait for the health check. |
| API exits at start with `[env] Invalid environment configuration` | A required value is missing in `.env`. The log lists the exact key. |
| Login works, then the app logs out at once | Cookies blocked. Use HTTPS, exact `CORS_ORIGINS`, and front the API with `api.YOUR-DOMAIN` over TLS. |
| Images fail to load | `MINIO_PUBLIC_URL` wrong, or `files.YOUR-DOMAIN` has no valid certificate. Check `curl -I https://files.YOUR-DOMAIN`. |
| Netlify page loads but API calls fail | `VITE_API_URL` is wrong or the deploy was built before you changed it. Change it and redeploy. |
| WebSocket falls back and live updates stop | Nginx is missing the upgrade headers. Use `nginx/api.conf`. |
| `502 Bad Gateway` from Nginx | API container is down or not on port 4000. `docker compose ps`, then `docker compose logs api`. |
| Build runs out of memory | Add swap (step 3) or use a larger shape. |
| `prisma: command not found` in a container | Run `docker compose exec api npx prisma migrate deploy`. The CLI is in the image. |
| Seed fails with `tsx` missing | Use the `npx --yes tsx prisma/seed.ts` command in step 5.4. |
| Salon or clinic is missing from the public list | Admin approval and an active plan are required. Approve it in the admin console and activate a plan for it. |

For the same problems on the free hosting setup, see the troubleshooting table in
[DEPLOYMENT-FREE.md](DEPLOYMENT-FREE.md).
