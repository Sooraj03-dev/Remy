// server/src/utils/resolveUser.ts
// Resolves the Neon database user record for a Clerk user ID, auto-syncing from Clerk if missing.

import { eq } from 'drizzle-orm';
import { clerkClient } from '@clerk/express';
import { getDb } from '../config/db';
import { users, type UserRecord } from '../db/schema/users';

/**
 * Finds the database user for a Clerk user ID.
 * If the user authenticated with Clerk but has not yet called /api/auth/sync,
 * fetches their profile from Clerk (in non-test environments) and upserts them.
 */
export async function resolveOrSyncDbUser(
  clerkUserId: string,
): Promise<UserRecord | null> {
  const db = getDb();

  const [existingByClerk] = await db
    .select()
    .from(users)
    .where(eq(users.clerkId, clerkUserId));

  if (existingByClerk) {
    return existingByClerk;
  }

  if (process.env.NODE_ENV === 'test' || !process.env.CLERK_SECRET_KEY) {
    return null;
  }

  try {
    const clerkUser = await clerkClient.users.getUser(clerkUserId);
    const primaryEmail =
      clerkUser.emailAddresses.find((e) => e.id === clerkUser.primaryEmailAddressId)
        ?.emailAddress ||
      clerkUser.emailAddresses[0]?.emailAddress ||
      `${clerkUserId}@campus.edu`;

    const fullName =
      [clerkUser.firstName, clerkUser.lastName].filter(Boolean).join(' ').trim() ||
      clerkUser.username ||
      primaryEmail.split('@')[0] ||
      'Campus Student';

    const avatarUrl = clerkUser.imageUrl || null;

    // Handle re-created Clerk accounts sharing an existing email address
    const [existingByEmail] = await db
      .select()
      .from(users)
      .where(eq(users.email, primaryEmail));

    if (existingByEmail) {
      const [updated] = await db
        .update(users)
        .set({
          clerkId: clerkUserId,
          fullName: existingByEmail.fullName || fullName,
          avatarUrl: avatarUrl ?? existingByEmail.avatarUrl,
          updatedAt: new Date(),
        })
        .where(eq(users.id, existingByEmail.id))
        .returning();
      console.log(`[AuthSync] Linked existing user ${updated.id} to Clerk ${clerkUserId}`);
      return updated;
    }

    const [created] = await db
      .insert(users)
      .values({
        clerkId: clerkUserId,
        fullName,
        email: primaryEmail,
        avatarUrl,
        role: 'student',
      })
      .returning();

    console.log(`[AuthSync] Auto-synced Clerk user ${clerkUserId} -> DB ${created.id}`);
    return created;
  } catch (err) {
    console.warn('[AuthSync] Failed to auto-sync Clerk user:', err);
    return null;
  }
}
