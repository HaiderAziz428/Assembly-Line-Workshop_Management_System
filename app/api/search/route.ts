import { resolveUser } from "@/lib/auth-guard";
import { rateLimit } from "@/lib/rate-limit";
import { emptyResults } from "@/lib/search";
import { runSearch } from "@/lib/search-server";
import { queryTextSchema } from "@/lib/validation/queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The dropdown stays short; the /search page shows the longer list. */
const DROPDOWN_LIMIT = 8;

/**
 * A route handler rather than a Server Action, on purpose. Next dispatches
 * Server Actions one at a time per client, so search-as-you-type queued every
 * keystroke behind the last, and an action cannot be cancelled. A plain GET
 * can be aborted the moment the next character is typed.
 */
export async function GET(request: Request) {
  const user = await resolveUser();
  if (!user) {
    return Response.json({ error: "Not signed in" }, { status: 401 });
  }

  if (!rateLimit(`search:${user.id}`, { limit: 240, windowMs: 60_000 }).ok) {
    return Response.json({ error: "Too many searches" }, { status: 429 });
  }

  const query = queryTextSchema.parse(
    new URL(request.url).searchParams.get("q") ?? "",
  );

  const results = query
    ? await runSearch(query, DROPDOWN_LIMIT)
    : emptyResults("");

  return Response.json(results, {
    headers: { "Cache-Control": "private, no-store" },
  });
}
