<?php
namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Table `merchants` (timestamps are epoch milliseconds managed by the application). */
class Merchant extends Model
{
    protected $table = 'merchants';
    public $timestamps = false;
    protected $guarded = [];
    public function branches() { return $this->hasMany(Branch::class); }
    public function offers() { return $this->hasMany(Offer::class); }
    public function reviews() { return $this->hasMany(Review::class); }
    public function employees() { return $this->hasMany(MerchantEmployee::class); }
    public function documents() { return $this->hasMany(MerchantDocument::class); }
    public function locality() { return $this->belongsTo(Geo::class, 'locality_id'); }
}
