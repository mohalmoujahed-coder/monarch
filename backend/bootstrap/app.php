<?php

use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $proxies = app()->bound('config') ? config('monarch.trusted_proxies') : env('TRUSTED_PROXIES', '*');
        $middleware->trustProxies(at: \App\Support\ProductionGuard::proxyList($proxies));
        $middleware->append(\App\Http\Middleware\SecurityHeaders::class);
        // the API keeps raw input (passwords are never trimmed; '' keeps its meaning)
        $middleware->remove([\Illuminate\Foundation\Http\Middleware\TrimStrings::class, \Illuminate\Foundation\Http\Middleware\ConvertEmptyStringsToNull::class]);
        $middleware->api(prepend: [\App\Http\Middleware\Authenticate::class], append: ['throttle:api']);
        $middleware->alias([
            'role' => \App\Http\Middleware\RequireRole::class,
            'perm' => \App\Http\Middleware\RequirePerm::class,
            'merchant' => \App\Http\Middleware\MerchantScope::class,
        ]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(fn (Request $r) => $r->is('api/*'));
        $exceptions->render(function (\Throwable $e, Request $r) {
            if (!$r->is('api/*')) return null;
            if ($e instanceof \Illuminate\Http\Exceptions\ThrottleRequestsException) return response()->json(['error' => 'too_many'], 429, $e->getHeaders());
            if ($e instanceof \Symfony\Component\HttpKernel\Exception\NotFoundHttpException) return response()->json(['error' => 'not_found'], 404);
            if ($e instanceof \Symfony\Component\HttpKernel\Exception\MethodNotAllowedHttpException) return response()->json(['error' => 'not_found'], 404);
            if ($e instanceof \Illuminate\Http\Exceptions\PostTooLargeException) return response()->json(['error' => 'file_too_large'], 413);
            if ($e instanceof \Symfony\Component\HttpKernel\Exception\HttpExceptionInterface) return response()->json(['error' => 'error'], $e->getStatusCode());
            report($e);
            return response()->json(['error' => 'server_error'], 500);
        });
    })->create();
