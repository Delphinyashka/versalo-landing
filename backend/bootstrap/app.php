<?php

use App\Http\Requests\StoreLeadRequest;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Middleware\HandleCors;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/api/health',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        // The page and the API share one origin, so cross-origin access is never needed.
        $middleware->remove(HandleCors::class);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        // JSON for the page's fetch() calls; a plain form post (no JavaScript) gets a
        // redirect back to the page instead of a raw error.
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*') && ! StoreLeadRequest::isPlainFormPost($request),
        );
        $exceptions->render(function (Throwable $e, Request $request) {
            if ($request->is('api/lead') && StoreLeadRequest::isPlainFormPost($request)) {
                return redirect('/#signup-failed', 303);
            }

            return null;
        });

        // A database error message carries the SQL and its bindings, i.e. people's
        // names and emails. Log what failed, not who.
        $exceptions->report(function (QueryException $e) {
            Log::error('Database error', ['sqlstate' => $e->getCode(), 'connection' => $e->getConnectionName()]);

            return false;
        });
    })->create();
