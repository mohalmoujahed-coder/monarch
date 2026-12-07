<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

// Daily database backup at 03:00 Damascus time (needs the cron entry: * * * * * php artisan schedule:run — see docs/DEPLOY_HOSTINGER.md)
Illuminate\Support\Facades\Schedule::command('monarch:backup --keep=' . (int) config('monarch.backup_keep', 14))
    ->dailyAt('03:00')->timezone('Asia/Damascus')->withoutOverlapping()->onOneServer();

// Shared hosting has no long-running daemon. The existing every-minute schedule:run cron drains the database queue and exits.
Illuminate\Support\Facades\Schedule::command('queue:work --stop-when-empty --max-time=50 --tries=5 --backoff=10')
    ->everyMinute()->withoutOverlapping()->onOneServer();

// Reclaim pending deliveries whose lease expired, and dispatch notifications whose outbox row never left the request.
Illuminate\Support\Facades\Schedule::command('monarch:recover-deliveries')
    ->everyMinute()->withoutOverlapping()->onOneServer();

Illuminate\Support\Facades\Schedule::command('monarch:process-outbox')
    ->everyMinute()->withoutOverlapping()->onOneServer();

Illuminate\Support\Facades\Schedule::command('monarch:expire-monetization')
    ->everyMinute()->withoutOverlapping()->onOneServer();
