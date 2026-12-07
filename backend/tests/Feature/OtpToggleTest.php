<?php

namespace Tests\Feature;

use App\Support\Monarch;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class OtpToggleTest extends TestCase
{
    use DatabaseTransactions;

    private function setOtp(bool $on): void
    {
        $cur = Monarch::getSetting('general', []) ?: [];
        $cur['otpEnabled'] = $on;
        Monarch::setSetting('general', $cur);
        Monarch::bustCatalog();
    }

    public function test_auth_start_reports_otp_flag(): void
    {
        $this->setOtp(false);
        $this->postJson('/api/public/auth/start', ['phone' => '0933123456'])
            ->assertOk()
            ->assertJsonPath('otp_enabled', false);
        $this->setOtp(true);
        $this->postJson('/api/public/auth/start', ['phone' => '0933123456'])
            ->assertOk()
            ->assertJsonPath('otp_enabled', true);
    }

    public function test_register_and_login_skip_otp_when_disabled(): void
    {
        $this->setOtp(false);
        $session = $this->postJson('/api/public/session', ['device' => 'otp-off-' . uniqid()])->assertOk();
        $token = $session->json('token');
        $phone = '0933' . substr((string) time(), -6);

        $this->withToken($token)->postJson('/api/public/register', [
            'name' => 'Skip OTP', 'phone' => $phone, 'age' => 28, 'gender' => 'male',
        ])->assertOk()->assertJsonPath('user.registered', true);

        $again = $this->postJson('/api/public/session', ['device' => 'otp-off-b-' . uniqid()])->assertOk();
        $this->withToken($again->json('token'))->postJson('/api/public/login-otp', ['phone' => $phone])
            ->assertOk()
            ->assertJsonPath('user.phone', $phone);
    }

    public function test_register_requires_otp_when_enabled(): void
    {
        $this->setOtp(true);
        $session = $this->postJson('/api/public/session', ['device' => 'otp-on-' . uniqid()])->assertOk();
        $this->withToken($session->json('token'))->postJson('/api/public/register', [
            'name' => 'Need OTP', 'phone' => '0944' . substr((string) time(), -6), 'age' => 28, 'gender' => 'male',
        ])->assertStatus(400)->assertJsonPath('error', 'otp_required');
    }
}
