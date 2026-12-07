<?php
namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Table `branches` (timestamps are epoch milliseconds managed by the application). */
class Branch extends Model
{
    protected $table = 'branches';
    public $timestamps = false;
    protected $guarded = [];
    public function merchant() { return $this->belongsTo(Merchant::class); }
    public function locality() { return $this->belongsTo(Geo::class, 'locality_id'); }
}
