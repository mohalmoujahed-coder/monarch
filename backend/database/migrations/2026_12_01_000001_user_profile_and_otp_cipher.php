<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::table('users', function (Blueprint $t) {
            $t->unsignedTinyInteger('age')->nullable()->after('name');
            $t->string('gender', 10)->nullable()->after('age');
        });
        Schema::table('otp_codes', function (Blueprint $t) {
            $t->text('code_enc')->nullable()->after('code_hash');
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $t) {
            $t->dropColumn(['age', 'gender']);
        });
        Schema::table('otp_codes', function (Blueprint $t) {
            $t->dropColumn('code_enc');
        });
    }
};
