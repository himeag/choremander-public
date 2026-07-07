import { z } from "zod";

/**
 * Shape-only id check for server-action inputs — use this, never
 * `z.string().uuid()`. zod's `.uuid()` enforces RFC version bits, which
 * rejects legitimate rows like the seeded fixtures (hand-written ids with a
 * zero version nibble), so it passes every e2e fixture and then fails against
 * seeded data in local dev. Validity of the id is the database's job — RLS
 * decides what it may touch.
 */
export const uuidish = z
  .string()
  .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
