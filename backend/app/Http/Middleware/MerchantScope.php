<?php
namespace App\Http\Middleware;

use App\Http\Controllers\MerchantController;
use Closure;
use Illuminate\Http\Request;

/** Scopes every /api/merchant request to the caller's own store (and employee permissions/branch). */
class MerchantScope
{
    public function handle(Request $request, Closure $next)
    {
        if ($deny = MerchantController::resolve($request)) return $deny;
        return $next($request);
    }
}
