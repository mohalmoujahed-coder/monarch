<?php

namespace App\Providers;

use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        //
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        // floats (coordinates, commission rates) are bound to SQL as strings — keep full round-trip precision
        ini_set('precision', '-1');
        \App\Support\ProductionGuard::assertSafe((string) $this->app->environment(), (string) config('monarch.otp.driver'), config('monarch.trusted_proxies'));

        // Rate limiters are defined here (not in the routing callback) so they also exist when routes are cached
        // (php artisan route:cache). Per IP per minute, from config/monarch.php (keeps working with config:cache).
        foreach (['api', 'auth', 'otp', 'claims', 'scan', 'uploads'] as $name) {
            RateLimiter::for($name, fn (Request $r) => Limit::perMinute((int) config('monarch.rate.' . $name))->by($r->ip()));
        }
    }
}
