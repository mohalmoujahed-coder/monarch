<?php

namespace Tests\Unit;

use App\Support\ProductionGuard;
use PHPUnit\Framework\TestCase;

class ProductionGuardTest extends TestCase
{
    public function test_local_keeps_log_driver_and_wildcard_proxies(): void
    {
        ProductionGuard::assertSafe('local', 'log', '*');
        $this->assertSame('*', ProductionGuard::proxyList('*'));
        $this->assertSame(['1.2.3.4', '10.0.0.0/8'], ProductionGuard::proxyList('1.2.3.4, 10.0.0.0/8'));
    }

    public function test_production_refuses_log_otp(): void
    {
        $this->expectException(\RuntimeException::class);
        ProductionGuard::assertSafe('production', 'log', '1.2.3.4');
    }

    public function test_production_refuses_wildcard_proxies(): void
    {
        $this->expectException(\RuntimeException::class);
        ProductionGuard::assertSafe('production', 'http', '*');
    }

    public function test_production_accepts_http_otp_and_explicit_proxies(): void
    {
        ProductionGuard::assertSafe('production', 'http', '1.2.3.4');
        $this->assertTrue(true);
    }
}
