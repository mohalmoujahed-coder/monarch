<?php
namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Table `notifications` (timestamps are epoch milliseconds managed by the application). */
class Notification extends Model
{
    protected $table = 'notifications';
    public $timestamps = false;
    protected $guarded = [];
}
