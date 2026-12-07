<?php
namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Table `reviews` (timestamps are epoch milliseconds managed by the application). */
class Review extends Model
{
    protected $table = 'reviews';
    public $timestamps = false;
    protected $guarded = [];
    public function merchant() { return $this->belongsTo(Merchant::class); }
    public function user() { return $this->belongsTo(User::class); }
}
