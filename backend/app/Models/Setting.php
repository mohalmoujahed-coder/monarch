<?php
namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Table `settings` (timestamps are epoch milliseconds managed by the application). */
class Setting extends Model
{
    protected $table = 'settings';
    public $timestamps = false;
    protected $guarded = [];
    protected $primaryKey = 'key';
    public $incrementing = false;
    protected $keyType = 'string';
}
