<?php
namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Table `banners` (timestamps are epoch milliseconds managed by the application). */
class Banner extends Model
{
    protected $table = 'banners';
    public $timestamps = false;
    protected $guarded = [];
}
