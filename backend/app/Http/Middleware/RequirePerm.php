<?php
namespace App\Http\Middleware;

use App\Support\Access;
use Closure;
use Illuminate\Http\Request;

/** Server-side admin permission check — every admin route declares the permission it needs. */
class RequirePerm
{
    public function handle(Request $request, Closure $next, string $perm)
    {
        $u = $request->attributes->get('user');
        if (!$u) return response()->json(['error' => 'unauthorized'], 401);
        if (!Access::can($u, $perm)) return response()->json(['error' => 'forbidden', 'need' => $perm], 403);
        return $next($request);
    }
}
