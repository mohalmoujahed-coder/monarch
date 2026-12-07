<?php
namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Table `payouts` (timestamps are epoch milliseconds managed by the application). */
class Payout extends Model
{
    protected $table = 'payouts';
    public $timestamps = false;
    protected $guarded = [];
    public function merchant() { return $this->belongsTo(Merchant::class); }
}
