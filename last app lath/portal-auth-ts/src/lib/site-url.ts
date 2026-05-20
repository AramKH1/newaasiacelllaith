/** Production portal URL (Vercel). Override with NEXT_PUBLIC_SITE_URL in the host dashboard. */
export const SITE_URL_DEFAULT = "https://portal-auth-ts.vercel.app";

export function getSiteUrl(): string {
  const raw = process.env.NEXT_PUBLIC_SITE_URL?.trim() || SITE_URL_DEFAULT;
  return raw.replace(/\/$/, "");
}
