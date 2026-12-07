<?php
namespace Tests\Unit;

use App\Services\Monetization\CommissionService;
use Tests\TestCase;

class CommissionServiceTest extends TestCase
{
    public function test_percentage_of_offer_price_only(): void
    {
        $this->assertSame(200, CommissionService::compute('percentage', 10000, 2, 0));
        $this->assertSame(1000, CommissionService::compute('percentage', 50000, 2, 0));
        $this->assertSame(500, CommissionService::compute('fixed_per_redemption', 10000, 2, 500));
        $this->assertSame(700, CommissionService::compute('hybrid', 10000, 2, 500));
    }

    public function test_service_source_never_reads_loyalty_or_invoice_reports(): void
    {
        $src = file_get_contents(dirname(__DIR__, 2) . '/app/Services/Monetization/CommissionService.php');
        $this->assertIsString($src);
        $this->assertStringNotContainsString('loyalty_', $src);
        $this->assertStringNotContainsString('merchant_invoice', $src);
        $this->assertStringNotContainsString('invoice_amount', $src);
    }
}
