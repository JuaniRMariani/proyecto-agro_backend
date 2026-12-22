import type { EntityManager } from 'typeorm';

/**
 * `user.isAdmin` opens the metrics panel and is only set by hand
 * (scripts/admin-grant.ts). It is not mapped in the User entity on purpose:
 * TypeORM would name it in every query, and signing in would break on a
 * database where AddMetrics has not run yet. Read through jsonb, a missing
 * column is just "not an admin".
 */
export async function readIsAdmin(
  manager: EntityManager,
  userId: string,
): Promise<boolean> {
  const rows = await manager.query<{ isAdmin: boolean | null }[]>(
    `SELECT (to_jsonb(u)->>'isAdmin')::boolean AS "isAdmin"
     FROM "user" u WHERE u.id = $1`,
    [userId],
  );
  return rows[0]?.isAdmin === true;
}
