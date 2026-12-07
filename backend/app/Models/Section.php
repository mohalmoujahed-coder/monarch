<?php
namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Table `sections` (timestamps are epoch milliseconds managed by the application). */
class Section extends Model
{
    protected $table = 'sections';
    public $timestamps = false;
    protected $guarded = [];
    protected $primaryKey = 'key';
    public $incrementing = false;
    protected $keyType = 'string';
}
