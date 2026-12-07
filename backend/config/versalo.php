<?php

return [

    // Signups accepted from one IP address per 10 minutes. Generous enough for an
    // office sharing one address, low enough to make scripted spam pointless.
    'lead_rate_limit' => (int) env('LEAD_RATE_LIMIT', 20),

    // How long a signup is kept. The page promises deletion within 30 days.
    'lead_retention_days' => 30,

];
