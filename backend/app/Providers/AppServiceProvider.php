<?php

namespace App\Providers;

use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    public function boot(): void
    {
        // Keyed by IP in the cache only (hashed by Laravel); addresses are never stored with leads.
        RateLimiter::for('leads', fn (Request $request) => Limit::perMinutes(10, config('versalo.lead_rate_limit'))
            ->by($request->ip()));
    }
}
