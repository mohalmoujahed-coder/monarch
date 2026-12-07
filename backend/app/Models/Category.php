<?php
namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Table `categories` (timestamps are epoch milliseconds managed by the application). */
class Category extends Model
{
    protected $table = 'categories';
    public $timestamps = false;
    protected $guarded = [];
    public function parent() { return $this->belongsTo(Category::class, 'parent_id'); }
    public function children() { return $this->hasMany(Category::class, 'parent_id'); }
}
