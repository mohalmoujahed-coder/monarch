<?php

namespace App\Exceptions;

/** Network, HTTP 429, or HTTP 5xx from FCM. The queue job retries; the delivery row stays pending. */
class FcmTemporaryException extends \RuntimeException
{
}
