<?php
namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Table `claims` (timestamps are epoch milliseconds managed by the application). */
class Claim extends Model
{
    protected $table = 'claims';
    public $timestamps = false;
    protected $guarded = [];
    public function offer() { return $this->belongsTo(Offer::class); }
    public function user() { return $this->belongsTo(User::class); }
    public function transaction() { return $this->hasOne(Transaction::class); }
}
