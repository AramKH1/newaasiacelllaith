import { requireAuth } from "@/lib/auth/require-auth";
import { ALL_BASIC_PORTAL_ROLES } from "@/types/auth";
import { getCategoriesAndDomains } from "@/lib/data/queries";
import { PageHeader } from "@/components/ui/page-header";
import { SearchClient } from "@/components/knowledge/search-client";

export default async function SearchResultsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  await requireAuth(ALL_BASIC_PORTAL_ROLES);
  const params = await searchParams;
  const q = params.q || "";
  const { categories, domains } = await getCategoriesAndDomains();

  return (
    <div>
      <PageHeader title="Search Results" subtitle={q ? `Query: ${q}` : "Full-text search across knowledge base."} />
      <SearchClient initialQ={q} categories={categories as { id: string; name: string }[]} domains={domains as { id: string; name: string }[]} />
    </div>
  );
}
