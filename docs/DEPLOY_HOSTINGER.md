# Production deployment — Hostinger (also valid for any Apache/LiteSpeed PHP host or VPS)

The production server needs **PHP + MySQL only**. Node and Flutter are NOT needed on the server: the web front-ends
are already built into `backend/public`, and the mobile apps only talk to the API over HTTPS.

Recommended plan: Hostinger **Business** web hosting or higher (SSH + Composer + cron), or a VPS.

## 0. Before you start
* A domain pointing to Hostinger, and **SSL enabled** (hPanel → Security → SSL → free Let's Encrypt). HTTPS is mandatory:
  the apps refuse plain HTTP in production and the server sends HSTS.
* An SMS gateway account (for OTP sign-up / login / password reset) — see `MONARCH_SMS_*` below.

## 1. PHP version and extensions
hPanel → Advanced → **PHP Configuration**:
* PHP **8.2 or newer** (8.4 tested).
* Extensions enabled: `pdo_mysql, mbstring, xml, zip, gd, intl, bcmath, curl, fileinfo, sodium, openssl`.
* Recommended: `memory_limit 512M`, `upload_max_filesize 40M`, `post_max_size 48M`, `max_execution_time 300`.

## 2. Database
hPanel → Databases → **MySQL Databases**: create a database + user with a strong password. This is the
**production** database — never point tests or the import tools at it.

## 3. Upload the code
Upload the release ZIP (it contains no `.env`, no `vendor/`, no keystores) via hPanel → File Manager or SFTP, and
extract it **outside** `public_html`, e.g.:

```
/home/u123456789/domains/your-domain.com/monarch/         ← project (backend/, docs/, …)
/home/u123456789/domains/your-domain.com/public_html      ← will become a link to monarch/backend/public
```

Connect with SSH (hPanel → Advanced → SSH Access) and run:

```bash
cd ~/domains/your-domain.com/monarch/backend
composer install --no-dev --optimize-autoloader      # creates vendor/ (if Composer is unavailable: run this on your
                                                     # computer with PHP 8.2+, then upload the vendor/ folder)
cp .env.example .env
nano .env                                            # fill APP_URL, DB_*, MONARCH_OWNER_*, MONARCH_SMS_* (see below)
                                                     # put passwords in "double quotes" — an unquoted # cuts the value
php artisan key:generate --force
```

### Point the web root to `backend/public`
Only `backend/public` may be reachable from the internet (it holds `index.php`, the built web apps and `/uploads`).

```bash
cd ~/domains/your-domain.com
mv public_html public_html.bak        # keep Hostinger's default page just in case
ln -s ~/domains/your-domain.com/monarch/backend/public public_html
```

(On a VPS: set the Apache/Nginx document root to `…/monarch/backend/public`.)

## 4. Create the database schema, reference data and the owner

```bash
cd ~/domains/your-domain.com/monarch/backend
php artisan migrate --force
php artisan db:seed --class=ReferenceDataSeeder --force   # Syrian geography (338 places), categories, sections
php artisan monarch:create-owner                          # owner account from MONARCH_OWNER_* (password ≥ 12 chars)
```

Then **delete the `MONARCH_OWNER_PASSWORD` line from `.env`**. Production starts empty: no demo merchants, offers or users.

> Migrating the data of the original platform instead? Copy the JSON export to the server and run
> `php -d memory_limit=1G artisan monarch:import-legacy <dir> --force` followed by `monarch:verify-legacy <dir>`
> **on an empty database only** (`--force` wipes existing rows). Demo accounts from the export must then be removed or
> have their passwords changed.

## 5. Permissions and caches

```bash
chmod -R 775 storage bootstrap/cache public/uploads
php artisan storage:link 2>/dev/null || true   # not required (uploads live in public/uploads) — harmless
php artisan optimize                            # caches config, routes, views, events (re-run after every update)
```

## 6. Cron (automatic daily backup)
hPanel → Advanced → **Cron Jobs** → custom, every minute:

```
* * * * * cd /home/u123456789/domains/your-domain.com/monarch/backend && php artisan schedule:run >> /dev/null 2>&1
```

(If `php` is not found, use the full path shown by `which php` over SSH, e.g. `/usr/bin/php` or `/opt/alt/php84/usr/bin/php`.)
This single cron runs `monarch:backup` every day at 03:00 Damascus time (newest `MONARCH_BACKUP_KEEP` files) and, every minute, `queue:work --stop-when-empty --max-time=50` so push notifications leave the admin request. Do not add a second always-on worker on shared hosting.
See [BACKUP_RESTORE.md](BACKUP_RESTORE.md). Download a copy off the server and restore it once onto an empty database before relying on it. Do not restore over the live database.

## 7. Required `.env` values (production)

| Key | Value |
|---|---|
| `APP_ENV` / `APP_DEBUG` | `production` / `false` |
| `APP_URL` | `https://your-domain.com` |
| `DB_*` | the production database from step 2 |
| `MONARCH_OTP_DRIVER` | `http`. The process refuses to boot in production when this is `log`. |
| `MONARCH_SMS_URL`, `MONARCH_SMS_TOKEN`, `MONARCH_SMS_SENDER` | your SMS gateway. The server sends `POST {to, sender, message}` as JSON with `Authorization: Bearer <token>`. If your provider uses another format, adapt `OtpService::deliver()` (one function). |
| `MONARCH_OTP_EXPOSE_DEV` | `false` (ignored in production anyway) |
| `MONARCH_FCM_PROJECT_ID`, `MONARCH_FCM_CREDENTIALS` | optional push notifications — path to the Firebase service-account JSON stored **outside** `public_html` |
| `MONARCH_BACKUP_KEEP` | number of daily backups to keep (default 14) |
| `TRUSTED_PROXIES` | comma-separated proxy IPs or CIDRs. Production refuses an empty value and `*`. |
| `QUEUE_CONNECTION` | `database` |

After changing `.env`, run `php artisan optimize` again.

## 8. Smoke test after deployment
1. `https://your-domain.com/up` → "Application up".
2. `https://your-domain.com/api/public/bootstrap` → JSON.
3. `https://your-domain.com/.env` → **404** (must never show the file).
4. Sign in at `/admin` with the owner; Settings → Backups → "Create backup" → download works.
5. Publish the legal pages (Admin → Content pages: terms, privacy, about, FAQ) — the stores require a privacy URL.
6. Automated end-to-end check of the live install (24 checks, creates one test merchant `smoke@zip.test`):
   `OWNER_EMAIL=… OWNER_PASSWORD='…' python3 tests/smoke/production_smoke.py https://your-domain.com`
   — then delete the test merchant in Admin → Merchants. Also try it by hand once with the real apps.

## 9. Updating to a new version
```bash
php artisan monarch:backup     # always back up first
php artisan down
# upload/replace the code (keep .env, storage/, public/uploads/)
composer install --no-dev --optimize-autoloader
php artisan migrate --force
php artisan optimize
php artisan up
```

## 10. Security checklist
- [ ] HTTPS active, `APP_DEBUG=false`, `APP_ENV=production`
- [ ] `public_html` points only to `backend/public`; `/.env`, `/storage/…`, `/vendor/…` are not reachable
- [ ] owner password removed from `.env`; strong unique passwords for staff; staff get only the permissions they need
- [ ] Firebase JSON and backups stored outside the web root
- [ ] backups downloaded off-server regularly and a restore tested (BACKUP_RESTORE.md)
- [ ] the SMS gateway has a spending limit (OTP requests are rate-limited per IP and per number, but set a cap anyway)
- [ ] `TRUSTED_PROXIES` is the real proxy list, not `*`
- [ ] `php artisan schedule:run` is the only cron, and a queued notification moves from `jobs` to `notification_deliveries`

## 11. Capacity checklist — NOT VERIFIED

No SSH session to the Hostinger server was available, so none of these numbers were read from production. Fill them on the server. Do not copy a guess into this file.

```bash
php -i | grep -E 'memory_limit|max_execution_time|opcache.enable|opcache.validate_timestamps'
php-fpm -tt 2>/dev/null | grep -E 'pm.max_children|pm.max_requests|pm =' || true
nginx -T 2>/dev/null | grep -E 'worker_processes|worker_connections' || true
mysql -e "SHOW VARIABLES WHERE Variable_name IN ('max_connections','wait_timeout','max_user_connections');"
ps -C php -o pid,rss,cmd | head
```

Record `pm.max_children`, RSS per PHP-FPM child, `opcache.enable`, Nginx workers, MariaDB `max_connections` / `wait_timeout` / `max_user_connections`, and how many `queue:work` processes the minute cron actually starts (expected: one, because of `withoutOverlapping`). Saturation is when busy PHP-FPM children stay at `pm.max_children` or MariaDB threads stay at `max_connections`. Until this table is filled from the server, production capacity stays **NOT VERIFIED**.
