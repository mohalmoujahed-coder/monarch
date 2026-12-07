<?php

namespace App\Http\Controllers;

/** Serves the built web front-ends (customer /, Super Admin /admin, Merchant /merchant). Cache-safe (route:cache). */
class SpaController extends Controller
{
    public function customer() { return $this->page('index.html'); }
    public function admin() { return $this->page('admin.html'); }
    public function merchant() { return $this->page('merchant.html'); }

    private function page(string $file)
    {
        $p = public_path($file);
        return is_file($p)
            ? response()->file($p, ['Cache-Control' => 'no-cache', 'Content-Type' => 'text/html; charset=utf-8'])
            : response('Build the web front-end first (see docs/RUN_GUIDE.md)', 503);
    }
}
