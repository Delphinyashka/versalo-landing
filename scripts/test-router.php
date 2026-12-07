<?php

// Router for PHP's built-in server, used by the browser tests: serves the Astro
// build from dist/ and hands /api/* to Laravel (backend/public/index.php), the
// same split Caddy makes in production (deploy/Caddyfile).
$path = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';

if (str_starts_with($path, '/api/')) {
    require __DIR__.'/../backend/public/index.php';

    return true;
}

$dist = realpath(__DIR__.'/../dist');
$file = realpath($dist.$path);
if ($file !== false && str_starts_with($file, $dist) && (is_file($file) || is_file($file.'/index.html'))) {
    return false; // static file from dist/
}

http_response_code(404); // unknown path: same answer as Caddy's handle_errors
header('Content-Type: text/html; charset=utf-8');
readfile($dist.'/404.html');

return true;
