<?php
namespace App\Support;

/**
 * Password hashing.
 * New hashes: bcrypt (PHP password_hash, cost 12).
 * Legacy hashes imported from the original platform ("scrypt$<salt hex>$<hash hex>", N=16384 r=8 p=1, 64 bytes)
 * are verified with a pure-PHP scrypt implementation and transparently upgraded to bcrypt on the next
 * successful login, so no existing account loses access.
 */
final class Passwords
{
    public static function hash(string $pw): string
    {
        return password_hash($pw, PASSWORD_BCRYPT, ['cost' => 12]);
    }

    public static function verify(?string $pw, ?string $stored): bool
    {
        if (!$stored || $pw === null || $pw === '') return false;
        if (str_starts_with($stored, 'scrypt$')) {
            $p = explode('$', $stored);
            if (count($p) !== 3) return false;
            $salt = @hex2bin($p[1]); $ref = @hex2bin($p[2]);
            if ($salt === false || $ref === false) return false;
            if ((int) ini_get('memory_limit') > 0 && (int) ini_get('memory_limit') < 512) @ini_set('memory_limit', '512M'); // legacy-only path
            return hash_equals($ref, self::scrypt($pw, $salt, 16384, 8, 1, strlen($ref)));
        }
        return password_verify($pw, $stored);
    }

    public static function needsRehash(?string $stored): bool
    {
        return !$stored || str_starts_with($stored, 'scrypt$') || password_needs_rehash($stored, PASSWORD_BCRYPT, ['cost' => 12]);
    }

    /** RFC 7914 scrypt. */
    public static function scrypt(string $pw, string $salt, int $N, int $r, int $p, int $dkLen): string
    {
        $B = hash_pbkdf2('sha256', $pw, $salt, 1, $p * 128 * $r, true);
        $out = '';
        for ($i = 0; $i < $p; $i++) $out .= self::roMix(substr($B, $i * 128 * $r, 128 * $r), $N, $r);
        return hash_pbkdf2('sha256', $pw, $out, 1, $dkLen, true);
    }

    private static function roMix(string $B, int $N, int $r): string
    {
        $words = 32 * $r;
        $X = array_values(unpack('V*', $B));
        $V = [];
        for ($i = 0; $i < $N; $i++) { $V[$i] = $X; $X = self::blockMix($X, $r); }
        for ($i = 0; $i < $N; $i++) {
            $j = $X[$words - 16] & ($N - 1);
            $Vj = $V[$j];
            for ($k = 0; $k < $words; $k++) $X[$k] ^= $Vj[$k];
            $X = self::blockMix($X, $r);
        }
        return pack('V*', ...$X);
    }

    private static function blockMix(array $B, int $r): array
    {
        $X = array_slice($B, (2 * $r - 1) * 16, 16);
        $even = []; $odd = [];
        for ($i = 0; $i < 2 * $r; $i++) {
            for ($k = 0; $k < 16; $k++) $X[$k] ^= $B[$i * 16 + $k];
            $X = self::salsa($X);
            if ($i % 2 === 0) array_push($even, ...$X); else array_push($odd, ...$X);
        }
        return array_merge($even, $odd);
    }

    private static function salsa(array $in): array
    {
        [$x0, $x1, $x2, $x3, $x4, $x5, $x6, $x7, $x8, $x9, $x10, $x11, $x12, $x13, $x14, $x15] = $in;
        $m = 0xffffffff;
        for ($i = 0; $i < 8; $i += 2) {
            $t = ($x0 + $x12) & $m; $x4 ^= (($t << 7) | ($t >> 25)) & $m;
            $t = ($x4 + $x0) & $m; $x8 ^= (($t << 9) | ($t >> 23)) & $m;
            $t = ($x8 + $x4) & $m; $x12 ^= (($t << 13) | ($t >> 19)) & $m;
            $t = ($x12 + $x8) & $m; $x0 ^= (($t << 18) | ($t >> 14)) & $m;
            $t = ($x5 + $x1) & $m; $x9 ^= (($t << 7) | ($t >> 25)) & $m;
            $t = ($x9 + $x5) & $m; $x13 ^= (($t << 9) | ($t >> 23)) & $m;
            $t = ($x13 + $x9) & $m; $x1 ^= (($t << 13) | ($t >> 19)) & $m;
            $t = ($x1 + $x13) & $m; $x5 ^= (($t << 18) | ($t >> 14)) & $m;
            $t = ($x10 + $x6) & $m; $x14 ^= (($t << 7) | ($t >> 25)) & $m;
            $t = ($x14 + $x10) & $m; $x2 ^= (($t << 9) | ($t >> 23)) & $m;
            $t = ($x2 + $x14) & $m; $x6 ^= (($t << 13) | ($t >> 19)) & $m;
            $t = ($x6 + $x2) & $m; $x10 ^= (($t << 18) | ($t >> 14)) & $m;
            $t = ($x15 + $x11) & $m; $x3 ^= (($t << 7) | ($t >> 25)) & $m;
            $t = ($x3 + $x15) & $m; $x7 ^= (($t << 9) | ($t >> 23)) & $m;
            $t = ($x7 + $x3) & $m; $x11 ^= (($t << 13) | ($t >> 19)) & $m;
            $t = ($x11 + $x7) & $m; $x15 ^= (($t << 18) | ($t >> 14)) & $m;
            $t = ($x0 + $x3) & $m; $x1 ^= (($t << 7) | ($t >> 25)) & $m;
            $t = ($x1 + $x0) & $m; $x2 ^= (($t << 9) | ($t >> 23)) & $m;
            $t = ($x2 + $x1) & $m; $x3 ^= (($t << 13) | ($t >> 19)) & $m;
            $t = ($x3 + $x2) & $m; $x0 ^= (($t << 18) | ($t >> 14)) & $m;
            $t = ($x5 + $x4) & $m; $x6 ^= (($t << 7) | ($t >> 25)) & $m;
            $t = ($x6 + $x5) & $m; $x7 ^= (($t << 9) | ($t >> 23)) & $m;
            $t = ($x7 + $x6) & $m; $x4 ^= (($t << 13) | ($t >> 19)) & $m;
            $t = ($x4 + $x7) & $m; $x5 ^= (($t << 18) | ($t >> 14)) & $m;
            $t = ($x10 + $x9) & $m; $x11 ^= (($t << 7) | ($t >> 25)) & $m;
            $t = ($x11 + $x10) & $m; $x8 ^= (($t << 9) | ($t >> 23)) & $m;
            $t = ($x8 + $x11) & $m; $x9 ^= (($t << 13) | ($t >> 19)) & $m;
            $t = ($x9 + $x8) & $m; $x10 ^= (($t << 18) | ($t >> 14)) & $m;
            $t = ($x15 + $x14) & $m; $x12 ^= (($t << 7) | ($t >> 25)) & $m;
            $t = ($x12 + $x15) & $m; $x13 ^= (($t << 9) | ($t >> 23)) & $m;
            $t = ($x13 + $x12) & $m; $x14 ^= (($t << 13) | ($t >> 19)) & $m;
            $t = ($x14 + $x13) & $m; $x15 ^= (($t << 18) | ($t >> 14)) & $m;
        }
        return [($x0 + $in[0]) & $m, ($x1 + $in[1]) & $m, ($x2 + $in[2]) & $m, ($x3 + $in[3]) & $m, ($x4 + $in[4]) & $m, ($x5 + $in[5]) & $m, ($x6 + $in[6]) & $m, ($x7 + $in[7]) & $m,
            ($x8 + $in[8]) & $m, ($x9 + $in[9]) & $m, ($x10 + $in[10]) & $m, ($x11 + $in[11]) & $m, ($x12 + $in[12]) & $m, ($x13 + $in[13]) & $m, ($x14 + $in[14]) & $m, ($x15 + $in[15]) & $m];
    }
}
