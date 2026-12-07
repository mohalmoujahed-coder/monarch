<?php
namespace App\Models;

use Illuminate\Foundation\Auth\User as Authenticatable;
use Laravel\Sanctum\HasApiTokens;

/**
 * Every account of the platform (owner, staff, merchants, merchant employees, customers).
 * Role is one of super_admin | admin | merchant | customer. Timestamps are epoch milliseconds.
 */
class User extends Authenticatable
{
    use HasApiTokens;

    public $timestamps = false;
    protected $table = 'users';
    protected $guarded = ['id'];
    protected $hidden = ['password_hash'];
    protected $casts = ['is_owner' => 'boolean', 'permissions' => 'array'];

    public function getAuthPassword() { return $this->password_hash; }
    public function merchant() { return $this->belongsTo(Merchant::class); }
    public function employee() { return $this->hasOne(MerchantEmployee::class); }
}
