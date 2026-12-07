<?php
namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Table `device_tokens` (timestamps are epoch milliseconds managed by the application). */
class DeviceToken extends Model
{
    protected $table = 'device_tokens';
    public $timestamps = false;
    protected $guarded = [];
    public function user() { return $this->belongsTo(User::class); }
}
