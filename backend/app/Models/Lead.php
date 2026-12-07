<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\MassPrunable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;

/**
 * A trial signup from the landing page. One row per email and plan; timestamps
 * are UTC (config/app.php). Deleted 30 days after the last signup (prunable()).
 */
final class Lead extends Model
{
    use MassPrunable;

    protected $fillable = [
        'email', 'name', 'plan',
        'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'gclid',
        'submissions',
    ];

    protected function casts(): array
    {
        return ['submissions' => 'integer'];
    }

    /**
     * Saves a signup in one statement. Signing up again updates the name and
     * counts the repeat instead of creating a duplicate; the first campaign that
     * brought the person in is kept.
     *
     * @param  array<string, string|null>  $attribution
     */
    public static function record(string $email, string $name, string $plan, array $attribution): void
    {
        $firstTouch = [];
        foreach (array_keys($attribution) as $column) {
            $firstTouch[$column] = DB::raw("coalesce(leads.{$column}, excluded.{$column})");
        }

        self::query()->upsert(
            [['email' => $email, 'name' => $name, 'plan' => $plan, 'submissions' => 1, ...$attribution]],
            uniqueBy: ['email', 'plan'],
            update: ['name', 'submissions' => DB::raw('leads.submissions + 1'), ...$firstTouch],
        );
    }

    public function prunable(): Builder
    {
        return self::query()->where('updated_at', '<', now()->subDays(config('versalo.lead_retention_days')));
    }
}
