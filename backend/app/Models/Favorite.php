<?php
namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Table `favorites` (timestamps are epoch milliseconds managed by the application). */
class Favorite extends Model
{
    protected $table = 'favorites';
    public $timestamps = false;
    protected $guarded = [];
    public $incrementing = false;
    protected $primaryKey = null;
}
