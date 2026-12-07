<?php
namespace Database\Seeders;

use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

/**
 * Reference data required by every environment:
 *  - geography: all 14 Syrian governorates, and the complete Rif Dimashq tree (10 districts, 37 sub-districts, all localities)
 *  - sections & categories (restaurants, cafés, products, Tourism & Entertainment with games — bowling, billiards,
 *    PlayStation, VR, escape rooms… — trips & hotels, activities & sports)
 *  - default platform settings
 * Idempotent: rows that already exist (same id) are left untouched.
 */
class ReferenceDataSeeder extends Seeder
{
    public function run(): void
    {
        $load = fn ($f) => json_decode(file_get_contents(__DIR__ . '/data/' . $f . '.json'), true);
        DB::transaction(function () use ($load) {
            foreach ($load('sections') as $s) DB::table('sections')->insertOrIgnore($s);
            $geo = $load('geo');
            usort($geo, fn ($a, $b) => array_search($a['level'], ['governorate', 'district', 'subdistrict', 'locality']) <=> array_search($b['level'], ['governorate', 'district', 'subdistrict', 'locality']));
            foreach (array_chunk($geo, 200) as $chunk) DB::table('geo')->insertOrIgnore($chunk);
            $cats = $load('categories');
            usort($cats, fn ($a, $b) => ($a['parent_id'] ? 1 : 0) <=> ($b['parent_id'] ? 1 : 0));
            foreach ($cats as $c) DB::table('categories')->insertOrIgnore($c);
            DB::table('settings')->insertOrIgnore(['key' => 'general', 'value' => json_encode(['appName' => 'MONARCH', 'supportPhone' => '', 'supportEmail' => '', 'currency' => 'SYP', 'defaultCommission' => 10, 'nearbyRadiusKm' => 25, 'maintenance' => false, 'allowRegistration' => true, 'otpEnabled' => true])]);
            foreach ([['2026-11-24-geo-b6-b7', 'B6 دير خبية · B7 ضاحية قدسيا + مدينة عدرا الصناعية (included in reference data)'], ['2026-11-24-categories-spec', 'spec categories (included in reference data)']] as [$id, $note])
                DB::table('schema_migrations')->insertOrIgnore(['id' => $id, 'applied_at' => (int) (microtime(true) * 1000), 'note' => $note]);
        });
    }
}
