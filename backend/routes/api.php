<?php

use App\Http\Controllers\StoreLeadController;
use App\Http\Middleware\GuardLeadEndpoint;
use Illuminate\Support\Facades\Route;

// POST /api/lead: the landing page's trial signup.
// Guard first (cheap refusals don't use up anyone's rate limit), then throttle.
Route::post('/lead', StoreLeadController::class)
    ->middleware([GuardLeadEndpoint::class, 'throttle:leads'])
    ->name('leads.store');
