import type { Metadata } from "next";

import { EmptyState } from "@/components/domain/global-search";
import { PageHeader } from "@/components/domain/page-header";
import { SearchResultsList } from "@/components/domain/search-results-list";
import { Card } from "@/components/ui/card";
import { getCurrentUser } from "@/lib/auth-guard";
import { MIN_QUERY_LENGTH } from "@/lib/search";
import { runSearch } from "@/lib/search-server";
import { queryTextSchema } from "@/lib/validation/queries";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Search") };
}

const PAGE_LIMIT = 50;

export default async function SearchPage({ searchParams }: PageProps<"/search">) {
  const t = await getT();
  await getCurrentUser();

  const { q } = await searchParams;
  const query = typeof q === "string" ? queryTextSchema.parse(q) : "";

  if (query.length < MIN_QUERY_LENGTH) {
    return (
      <>
        <PageHeader
          title={t("Search")}
          description={t("A phone number, part of a plate, a name, a car, a job or invoice number.")}
        />
        <Card className="p-6 text-sm text-muted-foreground">
          {t("Type at least {0} characters in the search box above.", MIN_QUERY_LENGTH)}
        </Card>
      </>
    );
  }

  const results = await runSearch(query, PAGE_LIMIT);

  return (
    <>
      <PageHeader
        title={t("Results for “{0}”", query)}
        description={
          results.total === 0 ? t("Nothing found.") : `${results.total} ${results.total === 1 ? t("match") : t("matches")}.`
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
