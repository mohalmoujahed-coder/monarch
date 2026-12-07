<?php
namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Table `ticket_messages` (timestamps are epoch milliseconds managed by the application). */
class TicketMessage extends Model
{
    protected $table = 'ticket_messages';
    public $timestamps = false;
    protected $guarded = [];
    public function ticket() { return $this->belongsTo(Ticket::class); }
}
