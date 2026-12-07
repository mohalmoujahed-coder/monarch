<?php
namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Table `otp_codes` (timestamps are epoch milliseconds managed by the application). */
class OtpCode extends Model
{
    protected $table = 'otp_codes';
    public $timestamps = false;
    protected $guarded = [];
}
