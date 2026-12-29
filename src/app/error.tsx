// ABOUTME: Route error boundary — shown when a page fails to render, such as when the database is unreachable.
// ABOUTME: Never shows the error's own text; offers a retry and keeps the site nav available.
"use client";

import { startTransition } from "react";
import { useRouter } from "next/navigation";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  const router = useRouter();

  // The failure usually happened on the server, so the page is fetched again before the boundary clears.
  function retry() {
    startTransition(() => {
      router.refresh();
      reset();
    });
  }

  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <title>Something went wrong · WikiAsOfNow</title>
      <h1 className="font-serif text-3xl font-medium tracking-tight text-ink-white">Something went wrong</h1>
      <p role="alert" className="mt-2 text-sm text-dust-gray">
        This page could not be loaded. Please try again.
      </p>
      <button
        type="button"
        onClick={retry}
        className="mt-4 rounded-md bg-ledger-olive px-4 py-2 text-sm font-medium text-ink-white"
      >
        Try again
      </button>
    </main>
  );
}
