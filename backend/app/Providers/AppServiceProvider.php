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
            ->by(self::clientNetwork((string) $request->ip())));
    }

    /**
     * The unit one visitor controls: an IPv4 address, or the /64 network of an IPv6
     * address (an ISP hands each connection a whole /64, so single addresses are free).
     */
    public static function clientNetwork(string $ip): string
    {
        $binary = @inet_pton($ip);
        if ($binary !== false && strlen($binary) === 16) {
            return 'v6:'.bin2hex(substr($binary, 0, 8));
        }

        return $ip;
    }
}
