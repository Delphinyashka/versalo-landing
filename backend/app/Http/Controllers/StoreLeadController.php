<?php

namespace App\Http\Controllers;

use App\Http\Requests\StoreLeadRequest;
use App\Models\Lead;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;

/**
 * POST /api/lead
 *
 *   201 {"ok":true}                                     saved, or already on file
 *   422 {"ok":false,"errors":{"name":"…","email":"…"}}  field errors (StoreLeadRequest)
 *   400 / 403 / 413 / 415 {"ok":false,"error":"…"}     refused (GuardLeadEndpoint)
 *   429                                                 rate limited (throttle:leads)
 *
 * A plain form post (no JavaScript) is answered with a 303 back to the page.
 */
final class StoreLeadController
{
    public function __invoke(StoreLeadRequest $request): JsonResponse|RedirectResponse
    {
        // Bots fill the hidden field: tell them it worked and store nothing.
        if (! $request->isFromBot()) {
            Lead::record(
                email: $request->string('email')->value(),
                name: $request->string('name')->value(),
                plan: $request->string('plan')->value(),
                attribution: $request->attribution(),
            );
        }

        if (StoreLeadRequest::isPlainFormPost($request)) {
            return redirect('/#signup-done', 303);
        }

        return response()->json(['ok' => true], 201);
    }
}
