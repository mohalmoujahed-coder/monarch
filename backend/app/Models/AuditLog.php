<?php
namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Table `audit_log` (timestamps are epoch milliseconds managed by the application). */
class AuditLog extends Model
{
    protected $table = 'audit_log';
    public $timestamps = false;
    protected $guarded = [];
}
