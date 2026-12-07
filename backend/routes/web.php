<?php
// Built web front-ends served by Laravel: customer web app (/), Super Admin (/admin), Merchant dashboard (/merchant).
use App\Http\Controllers\SpaController;
use Illuminate\Support\Facades\Route;

Route::get('/admin/{any?}', [SpaController::class, 'admin'])->where('any', '.*');
Route::get('/merchant/{any?}', [SpaController::class, 'merchant'])->where('any', '.*');
// SPA fallback for client routes only: server/storage paths and missing files (anything ending in .ext) get a real 404, not index.html
Route::get('/{any?}', [SpaController::class, 'customer'])->where('any', '^(?!api/|uploads/|build/|storage/|vendor/|\\.)(?!.*\\.[A-Za-z0-9]{2,5}$).*');
