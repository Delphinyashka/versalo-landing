<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('leads', function (Blueprint $table) {
            $table->id();
            $table->string('email', 254);
            $table->string('name', 100);
            $table->string('plan', 20);
            $table->string('utm_source', 200)->nullable();
            $table->string('utm_medium', 200)->nullable();
            $table->string('utm_campaign', 200)->nullable();
            $table->string('utm_term', 200)->nullable();
            $table->string('utm_content', 200)->nullable();
            $table->string('gclid', 200)->nullable();
            $table->unsignedInteger('submissions')->default(1);
            $table->timestamps(); // UTC: the app's time zone is UTC

            $table->unique(['email', 'plan']);
            $table->index('updated_at');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('leads');
    }
};
