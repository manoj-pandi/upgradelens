// Bump this number whenever the fix rules or the fix engine change.
// Cached /api/fixes results are stored with it, so results made by an older
// engine are never shown again: the next view simply computes them fresh.
export const FIX_ENGINE_VERSION = 1;
