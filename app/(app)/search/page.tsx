import type { Metadata } from "next";

import { EmptyState } from "@/components/domain/global-search";
import { PageHeader } from "@/components/domain/page-header";
import { SearchResultsList } from "@/components/domain/search-results-list";
import { Card } from "@/components/ui/card";
import { search } from "@/lib/actions/search";
import { MIN_QUERY_LENGTH } from "@/lib/search";

export const metadata: Metadata = { title: "Search" };

export default async function SearchPage({ searchParams }: PageProps<"/search">) {
  const { q } = await searchParams;
  const query = typeof q === "string" ? q.trim() : "";

  if (query.length < MIN_QUERY_LENGTH) {
    return (
      <>
        <PageHeader
          title="Search"
          description="A phone number, a registration plate, or a name. Anything you have."
        />
        <Card className="p-6 text-sm text-muted-foreground">
          Type at least {MIN_QUERY_LENGTH} characters in the search box above.
        </Card>
      </>
    );
  }

  const results = await search(query);

  return (
    <>
      <PageHeader
        title={`Results for “${query}”`}
        description={
          results.total === 0
            ? "Nothing found."
            : `${results.total} ${results.total === 1 ? "match" : "matches"}.`
        }
      />
      <Card className="overflow-hidden p-0">
        {results.total > 0 ? (
          <SearchResultsList results={results} />
        ) : (
          <EmptyState query={query} />
        )}
      </Card>
    </>
  );
}
