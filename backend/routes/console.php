<?php

use App\Models\Lead;
use Illuminate\Support\Facades\Schedule;

// The page promises that signups are deleted within 30 days (Lead::prunable()).
// On the server a systemd timer runs `php artisan schedule:run` every minute.
Schedule::command('model:prune', ['--model' => [Lead::class]])->daily()->onOneServer();
