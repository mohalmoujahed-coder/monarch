<?php
namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Table `geo` (timestamps are epoch milliseconds managed by the application). */
class Geo extends Model
{
    protected $table = 'geo';
    public $timestamps = false;
    protected $guarded = [];
    public function parent() { return $this->belongsTo(Geo::class, 'parent_id'); }
    public function children() { return $this->hasMany(Geo::class, 'parent_id'); }
}
