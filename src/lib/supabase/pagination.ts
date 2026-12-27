import "server-only";

const PAGE_SIZE = 1000;

/**
 * Fetches all rows from a Supabase PostgREST query by paginating in chunks of 1,000.
 * Avoids Supabase's default 1,000-row silent truncation on tables like `prices` and `daily_snapshots`.
 */
export async function fetchAllPages<T>(
  fetchPage: (
    from: number,
    to: number,
  ) => PromiseLike<{ data: T[] | null; error?: unknown }>,
  maxPages = 50,
): Promise<T[]> {
  const all: T[] = [];
  for (let page = 0; page < maxPages; page++) {
    const from = page * PAGE_SIZE;
    const to = from + PAGE_SIZE - 1;
    const { data, error } = await fetchPage(from, to);
    if (error || !data || data.length === 0) break;
    all.push(...data);
    if (data.length < PAGE_SIZE) break;
  }
  return all;
}
