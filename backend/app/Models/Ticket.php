<?php
namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Table `tickets` (timestamps are epoch milliseconds managed by the application). */
class Ticket extends Model
{
    protected $table = 'tickets';
    public $timestamps = false;
    protected $guarded = [];
    public function messages() { return $this->hasMany(TicketMessage::class); }
}
