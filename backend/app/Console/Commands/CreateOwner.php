<?php
namespace App\Console\Commands;

use App\Support\Passwords;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

/** Creates the platform owner (super admin, protected) from environment variables — credentials never live in code. */
class CreateOwner extends Command
{
    protected $signature = 'monarch:create-owner';
    protected $description = 'Create the owner account from MONARCH_OWNER_EMAIL / MONARCH_OWNER_PASSWORD [/ MONARCH_OWNER_NAME / MONARCH_OWNER_PHONE]';

    public function handle(): int
    {
        $email = mb_strtolower(trim((string) config('monarch.owner.email', ''))); $pw = (string) config('monarch.owner.password', '');
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) { $this->error('MONARCH_OWNER_EMAIL is missing or invalid'); return 1; }
        if (mb_strlen($pw) < 12) { $this->error('MONARCH_OWNER_PASSWORD must be at least 12 characters'); return 1; }
        if (app()->environment('production') && (str_ends_with($email, 'monarch.app') || in_array($pw, ['Monarch@2026', 'Admin@2026', 'Merchant@2026'], true))) { $this->error('demo credentials are not allowed in production'); return 1; }
        if (DB::table('users')->where('is_owner', 1)->exists()) { $this->error('an owner already exists — refusing to create another'); return 1; }
        if (DB::table('users')->where('email', $email)->exists()) { $this->error('this email is already used'); return 1; }
        DB::table('users')->insert(['role' => 'super_admin', 'name' => config('monarch.owner.name', 'Owner'), 'email' => $email, 'phone' => config('monarch.owner.phone') ?: null, 'password_hash' => Passwords::hash($pw), 'is_owner' => 1, 'permissions' => '[]', 'created_at' => (int) (microtime(true) * 1000)]);
        $this->info("owner created: $email — remove MONARCH_OWNER_PASSWORD from the environment now.");
        return 0;
    }
}
