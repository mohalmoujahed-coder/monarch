<?php
namespace Database\Seeders;

use Illuminate\Database\Seeder;

/** Production-safe seed: reference data only (no demo merchants, offers, customers or analytics). */
class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        $this->call(ReferenceDataSeeder::class);
    }
}
