<?php

namespace App\Http\Middleware;

use App\Http\Requests\StoreLeadRequest;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Cheap checks before a signup is looked at: it must come from our own page
 * (browsers send Origin / Sec-Fetch-Site on POST), be JSON or a plain form post,
 * be small, and, if JSON, actually parse. Every answer is marked no-store: it is
 * about a person's signup and must never sit in a shared or browser cache.
 */
final class GuardLeadEndpoint
{
    private const MAX_BODY_BYTES = 8192;

    private const ACCEPTED_TYPES = ['application/json', 'application/x-www-form-urlencoded', 'multipart/form-data'];

    public function handle(Request $request, Closure $next): Response
    {
        $response = $this->check($request) ?? $next($request);
        $response->headers->set('Cache-Control', 'no-store, private');

        return $response;
    }

    private function check(Request $request): ?Response
    {
        if (! $this->isSameOrigin($request)) {
            return $this->refuse($request, 403, 'cross_origin');
        }

        $type = strtolower(trim(explode(';', (string) $request->header('Content-Type'))[0]));
        if (! in_array($type, self::ACCEPTED_TYPES, true)) {
            return $this->refuse($request, 415, 'unsupported_media_type');
        }

        if (strlen($request->getContent()) > self::MAX_BODY_BYTES) {
            return $this->refuse($request, 413, 'payload_too_large');
        }

        if ($type === 'application/json' && ! is_array(json_decode($request->getContent(), true))) {
            return $this->refuse($request, 400, 'invalid_json');
        }

        return null;
    }

    private function isSameOrigin(Request $request): bool
    {
        $fetchSite = $request->header('Sec-Fetch-Site');
        if ($fetchSite !== null && ! in_array($fetchSite, ['same-origin', 'none'], true)) {
            return false;
        }

        $origin = $request->header('Origin');
        if ($origin === null) {
            return true; // not a browser form or fetch (curl, server-to-server)
        }

        $host = parse_url($origin, PHP_URL_HOST);
        if (! is_string($host)) {
            return false; // includes the opaque "null" origin
        }
        $port = parse_url($origin, PHP_URL_PORT);

        return strcasecmp($port === null ? $host : "{$host}:{$port}", $request->getHttpHost()) === 0;
    }

    private function refuse(Request $request, int $status, string $code): Response
    {
        if (StoreLeadRequest::isPlainFormPost($request)) {
            return redirect('/#signup-failed', 303);
        }

        return response()->json(['ok' => false, 'error' => $code], $status);
    }
}
