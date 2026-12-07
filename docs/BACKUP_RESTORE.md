# Backups and restore

## What is backed up
The whole MySQL database (all tables: users, merchants, branches, offers, coupons, transactions, payouts, expenses,
reviews, tickets, settings, audit log, …) as one consistent gzip-compressed SQL file `monarch-YYYY-MM-DDTHH-MM-SS.sql.gz`.
It is produced by PHP itself (no `mysqldump`/shell access needed — works on shared hosting) inside one
REPEATABLE-READ transaction, so all tables are captured at the same instant.

Files that are **not** in the SQL backup and must be copied separately:
* `backend/public/uploads/` — offer images, logos, banners (public media)
* `backend/storage/app/private/` — merchant documents (commercial register, IDs…)
* `backend/.env` — keep a copy in a password manager (contains the APP_KEY; OTP codes and tokens depend on it)

## Automatic backups
`php artisan monarch:backup --keep=14` runs every day at 03:00 (Damascus) through the Laravel scheduler, once the cron
entry from DEPLOY_HOSTINGER.md §6 is installed. Files go to `MONARCH_BACKUP_DIR` (default
`backend/storage/app/backups`, outside the web root). The newest `MONARCH_BACKUP_KEEP` files are kept.

## Manual backup
* Admin dashboard → **Settings & backup** → *Create backup* → *Download* (requires the `backup.manage` permission).
* Or over SSH: `php artisan monarch:backup`

**Keep copies off the server** (download weekly, or sync the backups folder to cloud storage). A backup that only
exists on the same server is lost with the server.

## Restore (tested)
⚠️ Restoring replaces the current data. Put the site in maintenance mode first and take a fresh backup of the current
state, in case you need to go back.

```bash
cd ~/domains/your-domain.com/monarch/backend
php artisan down
php artisan monarch:backup                          # safety copy of the current state
gunzip -c storage/app/backups/monarch-2026-11-26T03-00-00.sql.gz | mysql -u <db_user> -p <db_name>
php artisan optimize:clear && php artisan optimize
php artisan up
```

Without SSH: hPanel → Databases → **phpMyAdmin** → select the database → *Import* → choose the `.sql.gz` file
(phpMyAdmin accepts gzip; for very large files use SSH). Then restore `public/uploads` and `storage/app/private`
from your file copy if needed.

### Restore drill performed during delivery
A backup of the development database (1.9 MB compressed, 35 tables, 14,223 coupons, 127,877 events) was restored with the
command above into an empty database; `CHECKSUM TABLE` was identical for **all 35 tables** and Arabic text was intact.
Repeat this drill on your server after the first week (restore into a temporary database, compare, drop it).
