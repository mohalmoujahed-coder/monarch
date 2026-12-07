<?php

namespace Tests\Unit;

use App\Support\Passwords;
use PHPUnit\Framework\TestCase;

class PasswordsTest extends TestCase
{
    public function test_bcrypt_hash_verifies_and_rejects_wrong_password(): void
    {
        $h = Passwords::hash('Correct#2026');
        $this->assertStringStartsWith('$2y$', $h);
        $this->assertTrue(Passwords::verify('Correct#2026', $h));
        $this->assertFalse(Passwords::verify('wrong', $h));
    }
}
