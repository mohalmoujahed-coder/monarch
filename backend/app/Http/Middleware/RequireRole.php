<?php
namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;

class RequireRole
{
    public function handle(Request $request, Closure $next, string ...$roles)
    {
        $u = $request->attributes->get('user');
        if (!$u) return response()->json(['error' => 'unauthorized'], 401);
        if (!in_array($u->role, $roles, true)) return response()->json(['error' => 'forbidden'], 403);
        return $next($request);
    }
}
