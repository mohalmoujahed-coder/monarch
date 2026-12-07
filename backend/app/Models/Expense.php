<?php
namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Table `expenses` (timestamps are epoch milliseconds managed by the application). */
class Expense extends Model
{
    protected $table = 'expenses';
    public $timestamps = false;
    protected $guarded = [];
}
