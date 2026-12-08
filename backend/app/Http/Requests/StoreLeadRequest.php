<?php

namespace App\Http\Requests;

use Illuminate\Contracts\Validation\Validator;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * A trial signup. Same rules and the same wording as the page (public/js/site.js),
 * so a message from the server reads exactly like one from the browser.
 */
final class StoreLeadRequest extends FormRequest
{
    public const EMAIL_PATTERN = '/^[^\s@]+@(?:[^\s@.]+\.)+[^\s@.]{2,}$/u';

    public const ATTRIBUTION_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'gclid'];

    public const PLANS = ['starter'];

    /**
     * A form post made without JavaScript: answered with redirects, not JSON.
     * The method matters too: Caddy's FastCGI client gives a body-less PUT, PATCH,
     * DELETE or TRACE a default form Content-Type, and those must get a plain 405.
     */
    public static function isPlainFormPost(Request $request): bool
    {
        $type = strtolower(trim(explode(';', (string) $request->header('Content-Type'))[0]));

        return $request->isMethod('POST')
            && in_array($type, ['application/x-www-form-urlencoded', 'multipart/form-data'], true);
    }

    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        $clean = static function (mixed $value): string {
            if (! is_string($value) || ! mb_check_encoding($value, 'UTF-8')) {
                return '';
            }

            return trim((string) preg_replace('/[\x00-\x1F\x7F]+/u', ' ', $value));
        };

        $fields = [
            'name' => $clean($this->input('name')),
            'email' => mb_strtolower($clean($this->input('email'))),
            'plan' => $clean($this->input('plan')) ?: 'starter',
            'hp' => $clean($this->input('hp')),
        ];
        foreach (self::ATTRIBUTION_KEYS as $key) {
            // Attribution is best effort: shorten it, never reject a signup over it.
            $fields[$key] = mb_substr($clean($this->input($key)), 0, 200) ?: null;
        }

        $this->merge($fields);
    }

    public function rules(): array
    {
        return [
            'name' => ['required', 'string', 'max:100'],
            'email' => ['required', 'string', 'max:254', 'regex:'.self::EMAIL_PATTERN],
            'plan' => ['required', Rule::in(self::PLANS)],
        ];
    }

    public function messages(): array
    {
        $invalidEmail = 'Enter a valid email address, like name@yourstore.com.';

        return [
            'name.required' => 'Enter your name.',
            'name.max' => 'Use 100 characters or fewer.',
            'email.required' => 'Enter your email address.',
            'email.max' => $invalidEmail,
            'email.regex' => $invalidEmail,
            'plan.*' => 'Choose the Starter plan.',
        ];
    }

    /** Whether the hidden field only bots fill in has a value. */
    public function isFromBot(): bool
    {
        return $this->input('hp') !== '';
    }

    /** @return array<string, string|null> */
    public function attribution(): array
    {
        return $this->only(self::ATTRIBUTION_KEYS);
    }

    protected function failedValidation(Validator $validator): void
    {
        if (self::isPlainFormPost($this)) {
            throw new HttpResponseException(redirect('/#signup-failed', 303));
        }

        // One message per field, the shape the page reads: {"errors": {"email": "…"}}.
        throw new HttpResponseException(response()->json([
            'ok' => false,
            'errors' => array_map(fn (array $messages) => $messages[0], $validator->errors()->messages()),
        ], 422));
    }
}
