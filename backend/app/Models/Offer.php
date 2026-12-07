<?php
namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Table `offers` (timestamps are epoch milliseconds managed by the application). */
class Offer extends Model
{
    protected $table = 'offers';
    public $timestamps = false;
    protected $guarded = [];
    public function merchant() { return $this->belongsTo(Merchant::class); }
    public function branch() { return $this->belongsTo(Branch::class); }
    public function claims() { return $this->hasMany(Claim::class); }
}
