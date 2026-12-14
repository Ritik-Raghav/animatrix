import { Link, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { EmptyState } from "@/components/empty-state";
import { Page } from "@/components/page";
import { Button } from "@/components/ui/button";
import { usePageTitle } from "@/lib/use-page-title";

export function NotFoundView() {
  usePageTitle("Page not found");
  return (
    <Page>
      <h1 className="mb-8 type-title">This page doesn't exist</h1>
      <EmptyState
        title="Nothing at this address"
        description="The link may be out of date, or the page may have moved. Everything you make starts from Home."
      >
        <Button variant="primary" asChild>
          <Link to="/">Back to Home</Link>
        </Button>
      </EmptyState>
    </Page>
  );
}

export function ErrorView({ error, reset }: ErrorComponentProps) {
  const router = useRouter();
  usePageTitle("Something went wrong");
  return (
    <Page>
      <h1 className="mb-8 type-title">Something went wrong</h1>
      <EmptyState
        title="This page hit an unexpected error"
        description={
          <>
            Try again. If it keeps happening, the details are in the browser console.
            {import.meta.env.DEV && (
              <code className="mt-3 block rounded-chip bg-well px-2 py-1 font-mono text-12 text-text">
                {error instanceof Error ? error.message : String(error)}
              </code>
            )}
          </>
        }
      >
        <Button
          variant="primary"
          onClick={() => {
            reset();
            void router.invalidate();
          }}
        >
          Try again
        </Button>
        <Button asChild>
          <Link to="/">Go to Home</Link>
        </Button>
      </EmptyState>
    </Page>
  );
}
