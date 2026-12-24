import type { Session } from "next-auth";
import { getServerSession } from "next-auth";

import { authOptions } from "@/auth";

const EXPIRY_SAFETY_BUFFER_MS = 30 * 1000;

export async function getValidatedServerSession(): Promise<Session | null> {
  const session = await getServerSession(authOptions);
  if (!session?.user || !session.accessToken) {
    return null;
  }

  const expiresAt = session.accessTokenExpiresAt;
  if (typeof expiresAt !== "number") {
    return null;
  }

  if (Date.now() >= expiresAt - EXPIRY_SAFETY_BUFFER_MS) {
    return null;
  }

  return session;
}
