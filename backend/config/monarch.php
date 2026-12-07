<?php
// MONARCH platform configuration — values come from the environment (.env); no secrets are stored here.
return [
    // Comma-separated proxy addresses. Local default "*" . Production refuses "*" and an empty value.
    'trusted_proxies' => env('TRUSTED_PROXIES', '*'),
    'otp' => [
        'driver' => env('MONARCH_OTP_DRIVER', 'log'),            // log | http
        'ttl' => (int) env('MONARCH_OTP_TTL', 300),
        'expose_dev' => (bool) env('MONARCH_OTP_EXPOSE_DEV', false), // dev/test only: return the code in the API response (ignored in production)
        'require_for_signup' => (bool) env('MONARCH_REQUIRE_OTP', true),
        'ip_hourly' => (int) env('MONARCH_OTP_IP_HOURLY', 20),   // max OTP SMS per IP per hour
    ],
    'sms' => [
        'url' => env('MONARCH_SMS_URL'),
        'token' => env('MONARCH_SMS_TOKEN'),
        'sender' => env('MONARCH_SMS_SENDER', 'MONARCH'),
    ],
    'fcm' => [
        'project_id' => env('MONARCH_FCM_PROJECT_ID'),
        'credentials' => env('MONARCH_FCM_CREDENTIALS'), // absolute path to the service-account JSON (outside the web root)
    ],
    'upload_max_mb' => (int) env('MONARCH_UPLOAD_MAX_MB', 40),
    'backup_dir' => env('MONARCH_BACKUP_DIR') ?: storage_path('app/backups'),
    'backup_keep' => (int) env('MONARCH_BACKUP_KEEP', 14),
    // requests per minute per IP (read through config so they keep working after `php artisan config:cache`)
    'rate' => [
        'api' => (int) env('MONARCH_RATE_API', 240),
        'auth' => (int) env('MONARCH_RATE_AUTH', 30),
        'otp' => (int) env('MONARCH_RATE_OTP', 5),
        'claims' => (int) env('MONARCH_RATE_CLAIMS', 30),
        'scan' => (int) env('MONARCH_RATE_SCAN', 120),
        'uploads' => (int) env('MONARCH_RATE_UPLOADS', 30),
    ],
    // first owner account — used once by `php artisan monarch:create-owner`
    'owner' => [
        'name' => env('MONARCH_OWNER_NAME', 'Owner'),
        'email' => env('MONARCH_OWNER_EMAIL', ''),
        'phone' => env('MONARCH_OWNER_PHONE'),
        'password' => env('MONARCH_OWNER_PASSWORD', ''),
    ],
];
