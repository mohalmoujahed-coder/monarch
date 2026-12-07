<?php

namespace App\Support;

/** Production boot checks. Local and testing keep the development defaults. */
final class ProductionGuard
{
    public static function assertSafe(string $env, string $otpDriver, ?string $proxies): void
    {
        if ($env !== 'production') return;
        if ($otpDriver === 'log') {
            throw new \RuntimeException('MONARCH_OTP_DRIVER=log is refused when APP_ENV=production.');
        }
        $proxies = trim((string) $proxies);
        if ($proxies === '' || $proxies === '*' || str_contains($proxies, '<')) {
            throw new \RuntimeException('TRUSTED_PROXIES must list real proxy addresses when APP_ENV=production.');
        }
    }

    /** @return array<int,string>|string */
    public static function proxyList(?string $proxies): array|string
    {
        $proxies = trim((string) ($proxies ?? '*'));
        if ($proxies === '' || $proxies === '*') return '*';
        return array_values(array_filter(array_map('trim', explode(',', $proxies)), fn ($p) => $p !== ''));
    }
}
