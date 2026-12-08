<?php

namespace Tests\Feature;

use App\Models\Lead;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Tests\TestCase;

/**
 * POST /api/lead. Each test pins down one way the AI-written lead.php from the
 * review went wrong, so the mistake cannot quietly come back.
 */
final class StoreLeadTest extends TestCase
{
    use RefreshDatabase;

    private const VALID = ['name' => 'Ana Silva', 'email' => 'ana@example.com', 'plan' => 'starter'];

    #[Test]
    public function it_saves_a_valid_lead_and_answers_201_with_json(): void
    {
        $this->postJson('/api/lead', self::VALID)
            ->assertCreated()
            ->assertExactJson(['ok' => true])
            ->assertHeader('Cache-Control', 'no-store, private');

        $this->assertDatabaseHas('leads', ['email' => 'ana@example.com', 'name' => 'Ana Silva', 'plan' => 'starter', 'submissions' => 1]);
    }

    #[Test]
    public function it_stores_timestamps_in_utc(): void
    {
        // 23:30 UTC on 7 Dec is 18:30 the same day in New York: a server-local
        // date() would have written the wrong hour (and near midnight, the wrong day).
        $this->travelTo(Carbon::parse('2026-12-07 23:30:00', 'UTC'));

        $this->postJson('/api/lead', self::VALID)->assertCreated();

        $this->assertSame('2026-12-07 23:30:00', Lead::sole()->getRawOriginal('created_at'));
    }

    #[Test]
    public function it_keeps_the_utm_parameters_and_gclid_sent_by_the_page(): void
    {
        $this->postJson('/api/lead', self::VALID + [
            'utm_source' => 'google', 'utm_medium' => 'cpc', 'utm_campaign' => 'launch', 'gclid' => 'Cj0K-test',
        ])->assertCreated();

        $this->assertDatabaseHas('leads', [
            'email' => 'ana@example.com', 'utm_source' => 'google', 'utm_medium' => 'cpc', 'utm_campaign' => 'launch', 'gclid' => 'Cj0K-test',
        ]);
    }

    #[Test]
    public function it_answers_invalid_input_with_422_and_the_pages_own_messages(): void
    {
        $this->postJson('/api/lead', ['name' => '   ', 'email' => 'ana@example'])
            ->assertUnprocessable()
            ->assertExactJson(['ok' => false, 'errors' => [
                'name' => 'Enter your name.',
                'email' => 'Enter a valid email address, like name@yourstore.com.',
            ]]);

        $this->assertDatabaseCount('leads', 0);
    }

    /** @return array<string, array{string}> */
    public static function invalidEmails(): array
    {
        return array_combine(
            $emails = ['not-an-email', 'ana@', '@example.com', 'ana@example', 'ana @example.com', 'ana@example.c', 'ana@@example.com'],
            array_map(fn ($email) => [$email], $emails),
        );
    }

    #[Test]
    #[DataProvider('invalidEmails')]
    public function it_rejects_invalid_email_addresses(string $email): void
    {
        $this->postJson('/api/lead', ['name' => 'Ana', 'email' => $email])
            ->assertUnprocessable()
            ->assertJsonPath('errors.email', 'Enter a valid email address, like name@yourstore.com.');
    }

    #[Test]
    public function it_stores_sql_injection_attempts_as_plain_text(): void
    {
        $name = "Robert'); DROP TABLE leads;--";

        $this->postJson('/api/lead', ['name' => $name] + self::VALID)->assertCreated();

        $this->assertSame($name, Lead::sole()->name);
    }

    #[Test]
    public function it_never_echoes_what_people_typed(): void
    {
        $name = '<img src=x onerror=alert(1)>';

        $response = $this->postJson('/api/lead', ['name' => $name] + self::VALID)->assertCreated();

        $this->assertStringNotContainsString('<img', $response->getContent());
        $this->assertSame($name, Lead::sole()->name);
    }

    #[Test]
    public function signing_up_twice_updates_one_row_and_keeps_the_first_campaign(): void
    {
        $this->postJson('/api/lead', ['name' => 'Ana', 'email' => 'Ana@Example.com', 'utm_source' => 'google'] + self::VALID)->assertCreated();
        $this->postJson('/api/lead', ['name' => 'Ana Silva', 'email' => 'ana@example.com', 'utm_source' => 'newsletter'] + self::VALID)->assertCreated();

        $lead = Lead::sole();
        $this->assertSame('ana@example.com', $lead->email);
        $this->assertSame('Ana Silva', $lead->name);
        $this->assertSame(2, $lead->submissions);
        $this->assertSame('google', $lead->utm_source);
    }

    #[Test]
    public function the_hidden_bot_field_gets_a_success_answer_but_nothing_is_stored(): void
    {
        $this->postJson('/api/lead', self::VALID + ['hp' => 'https://spam.example'])->assertCreated();

        $this->assertDatabaseCount('leads', 0);
    }

    #[Test]
    public function requests_from_another_website_are_refused(): void
    {
        // Headers per request: withHeaders() would carry them into the next call.
        $this->postJson('/api/lead', self::VALID, ['Origin' => 'https://evil.example'])
            ->assertForbidden()
            ->assertExactJson(['ok' => false, 'error' => 'cross_origin']);
        $this->postJson('/api/lead', self::VALID, ['Sec-Fetch-Site' => 'cross-site'])->assertForbidden();
        $this->postJson('/api/lead', self::VALID, ['Origin' => 'null'])->assertForbidden();
        $this->assertDatabaseCount('leads', 0);

        // The page itself: same scheme, host and port as the app.
        $origin = rtrim(config('app.url'), '/');
        $this->postJson('/api/lead', self::VALID, ['Origin' => $origin, 'Sec-Fetch-Site' => 'same-origin'])->assertCreated();
        $this->assertDatabaseCount('leads', 1);
    }

    #[Test]
    public function only_post_is_allowed(): void
    {
        $this->getJson('/api/lead')->assertMethodNotAllowed()->assertHeader('Allow', 'POST');
    }

    #[Test]
    public function other_methods_get_a_405_even_with_a_form_content_type(): void
    {
        // Caddy's FastCGI client sends a body-less PUT/PATCH/DELETE as form-encoded;
        // that must not be mistaken for the no-JavaScript form post (a 303 redirect).
        foreach (['PUT', 'PATCH', 'DELETE'] as $method) {
            $this->call($method, '/api/lead', server: ['CONTENT_TYPE' => 'application/x-www-form-urlencoded'])
                ->assertMethodNotAllowed();
        }
    }

    #[Test]
    public function ipv6_visitors_are_limited_per_64_network_not_per_address(): void
    {
        config(['versalo.lead_rate_limit' => 2]);
        $sameNetwork = ['2001:db8:1:2::1', '2001:db8:1:2::abcd', '2001:db8:1:2:ffff::9'];

        foreach (array_slice($sameNetwork, 0, 2) as $i => $ip) {
            $this->withServerVariables(['REMOTE_ADDR' => $ip])
                ->postJson('/api/lead', ['email' => "v6-{$i}@example.com"] + self::VALID)->assertCreated();
        }
        // A third address in the same /64 is the same visitor: limited.
        $this->withServerVariables(['REMOTE_ADDR' => $sameNetwork[2]])
            ->postJson('/api/lead', ['email' => 'v6-2@example.com'] + self::VALID)->assertTooManyRequests();
        // Another /64 is someone else.
        $this->withServerVariables(['REMOTE_ADDR' => '2001:db8:1:3::1'])
            ->postJson('/api/lead', ['email' => 'v6-3@example.com'] + self::VALID)->assertCreated();
    }

    #[Test]
    public function unknown_body_types_broken_json_and_huge_bodies_are_refused(): void
    {
        $this->call('POST', '/api/lead', server: ['CONTENT_TYPE' => 'text/plain'], content: 'name=Ana')
            ->assertStatus(415);
        $this->call('POST', '/api/lead', server: ['CONTENT_TYPE' => 'application/json'], content: '{"name":')
            ->assertStatus(400);
        $this->call('POST', '/api/lead', server: ['CONTENT_TYPE' => 'application/json'], content: json_encode(['name' => str_repeat('a', 9000)]))
            ->assertStatus(413);
    }

    #[Test]
    public function too_many_signups_from_one_address_get_a_429(): void
    {
        config(['versalo.lead_rate_limit' => 3]);

        foreach (range(1, 3) as $i) {
            $this->postJson('/api/lead', ['email' => "ana{$i}@example.com"] + self::VALID)->assertCreated();
        }

        $this->postJson('/api/lead', ['email' => 'ana4@example.com'] + self::VALID)
            ->assertTooManyRequests()
            ->assertHeader('Retry-After');
        $this->assertDatabaseCount('leads', 3);
    }

    #[Test]
    public function a_form_post_without_javascript_redirects_back_to_the_page(): void
    {
        $form = ['CONTENT_TYPE' => 'application/x-www-form-urlencoded'];

        $this->call('POST', '/api/lead', self::VALID, server: $form)->assertRedirect('/#signup-done')->assertStatus(303);
        $this->call('POST', '/api/lead', ['name' => '', 'email' => 'x'], server: $form)->assertRedirect('/#signup-failed')->assertStatus(303);
        $this->assertDatabaseCount('leads', 1);
    }

    #[Test]
    public function signups_are_deleted_after_30_days(): void
    {
        $this->travelTo(now()->subDays(31));
        $this->postJson('/api/lead', ['email' => 'old@example.com'] + self::VALID)->assertCreated();
        $this->travelBack();
        $this->postJson('/api/lead', ['email' => 'new@example.com'] + self::VALID)->assertCreated();

        $this->artisan('model:prune', ['--model' => [Lead::class]])->assertSuccessful();

        $this->assertDatabaseMissing('leads', ['email' => 'old@example.com']);
        $this->assertDatabaseHas('leads', ['email' => 'new@example.com']);
    }
}
