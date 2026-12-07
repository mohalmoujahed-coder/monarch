<?php
namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Table `login_log` (timestamps are epoch milliseconds managed by the application). */
class LoginLog extends Model
{
    protected $table = 'login_log';
    public $timestamps = false;
    protected $guarded = [];
}
