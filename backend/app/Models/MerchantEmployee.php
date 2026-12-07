<?php
namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Table `merchant_employees` (timestamps are epoch milliseconds managed by the application). */
class MerchantEmployee extends Model
{
    protected $table = 'merchant_employees';
    public $timestamps = false;
    protected $guarded = [];
    protected $casts = ['permissions' => 'array', 'active' => 'boolean'];
    public function user() { return $this->belongsTo(User::class); }
    public function merchant() { return $this->belongsTo(Merchant::class); }
    public function branch() { return $this->belongsTo(Branch::class); }
}
