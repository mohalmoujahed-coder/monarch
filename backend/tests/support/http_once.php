<?php

/** Generic one-shot HTTP helper for race tests. Args: METHOD URI JSON TOKEN */
[$method, $uri, $json, $token] = array_pad(array_slice($argv, 1), 4, '');

require __DIR__ . '/../../vendor/autoload.php';
$app = require __DIR__ . '/../../bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();

try {
    $name = $app->make('db')->connection()->getDatabaseName();
    if ($name === 'monarch') {
        fwrite(STDERR, "refusing to run against the monarch database\n");
        exit(2);
    }
    $kernel = $app->make(Illuminate\Contracts\Http\Kernel::class);
    $server = ['HTTP_ACCEPT' => 'application/json', 'CONTENT_TYPE' => 'application/json'];
    if ($token !== '') $server['HTTP_AUTHORIZATION'] = 'Bearer ' . $token;
    $res = $kernel->handle(Illuminate\Http\Request::create($uri, $method, [], [], [], $server, $json));
    echo $res->getStatusCode() . "\n" . $res->getContent();
} catch (Throwable $e) {
    fwrite(STDERR, $e::class . ': ' . $e->getMessage() . "\n");
    exit(1);
}
