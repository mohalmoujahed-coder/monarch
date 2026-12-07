<?php

/** One claim from a fresh process. Prints the HTTP status and body. Refuses the development database. */
$slug = $argv[1] ?? '';
$device = $argv[2] ?? '';

require __DIR__ . '/../../vendor/autoload.php';
$app = require __DIR__ . '/../../bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();

try {
    $name = $app->make('db')->connection()->getDatabaseName();
    if ($name === 'monarch') {
        fwrite(STDERR, "refusing to claim against the monarch database\n");
        exit(2);
    }
    $kernel = $app->make(Illuminate\Contracts\Http\Kernel::class);
    $json = function (string $uri, array $body, ?string $token = null) use ($kernel) {
        $server = ['HTTP_ACCEPT' => 'application/json', 'CONTENT_TYPE' => 'application/json'];
        if ($token) $server['HTTP_AUTHORIZATION'] = 'Bearer ' . $token;
        return $kernel->handle(Illuminate\Http\Request::create($uri, 'POST', [], [], [], $server, json_encode($body)));
    };
    $session = $json('/api/public/session', ['device' => $device]);
    $payload = json_decode($session->getContent(), true) ?: [];
    $token = $payload['token'] ?? '';
    $id = $payload['user']['id'] ?? null;
    if ($token === '' || !$id) {
        fwrite(STDERR, "session " . $session->getStatusCode() . ' ' . $session->getContent() . "\n");
        exit(1);
    }
    Illuminate\Support\Facades\DB::table('users')->where('id', $id)->update([
        'name' => 'Race', 'phone' => 't' . $id, 'age' => 30, 'gender' => 'male', 'phone_verified_at' => App\Support\Monarch::now(),
    ]);
    $claim = $json('/api/public/claims', ['offer' => $slug], $token);
    echo $claim->getStatusCode() . "\n" . $claim->getContent();
} catch (Throwable $e) {
    fwrite(STDERR, $e::class . ': ' . $e->getMessage() . "\n");
    exit(1);
}
