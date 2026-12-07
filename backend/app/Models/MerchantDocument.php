<?php
namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Table `merchant_documents` (timestamps are epoch milliseconds managed by the application). */
class MerchantDocument extends Model
{
    protected $table = 'merchant_documents';
    public $timestamps = false;
    protected $guarded = [];
    public function merchant() { return $this->belongsTo(Merchant::class); }
}
