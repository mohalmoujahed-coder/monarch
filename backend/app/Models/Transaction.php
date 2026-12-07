<?php
namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Table `transactions` (timestamps are epoch milliseconds managed by the application). */
class Transaction extends Model
{
    protected $table = 'transactions';
    public $timestamps = false;
    protected $guarded = [];
    public function claim() { return $this->belongsTo(Claim::class); }
    public function merchant() { return $this->belongsTo(Merchant::class); }
}
