<?php
namespace App\Http\Middleware;

use App\Support\Access;
use App\Support\Monarch;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/** Resolves the bearer token (optional) for every /api request; routes then require roles/permissions. */
class Authenticate
{
    public function handle(Request $request, Closure $next)
    {
        $token = $request->bearerToken();
        $request->attributes->set('token', $token);
        $user = Access::userFromToken($token);
        $request->attributes->set('user', $user);
        if ($user) {
            $t = Monarch::now();
            if (!$user->last_seen_at || $t - $user->last_seen_at > 60000) DB::table('users')->where('id', $user->id)->update(['last_seen_at' => $t]);
        }
        return $next($request);
    }
}
