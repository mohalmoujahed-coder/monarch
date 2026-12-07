<?php
namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Table `events` (timestamps are epoch milliseconds managed by the application). */
class Event extends Model
{
    protected $table = 'events';
    public $timestamps = false;
    protected $guarded = [];
}
