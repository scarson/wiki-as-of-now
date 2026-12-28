// ABOUTME: Not-found page for unknown routes, articles, and worksheets — in the app's dark theme with a way onward.
// ABOUTME: Static copy only; rendered inside the root layout, so the site nav stays available.
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <h1 className="font-serif text-3xl font-medium tracking-tight text-ink-white">Page not found</h1>
      <p className="mt-2 text-sm text-dust-gray">
        Nothing is stored at this address. The link may be out of date — look the article up to find its current
        claims.
      </p>
      <p className="mt-4 text-sm">
        <Link href="/" className="text-iron-gall underline-offset-2 hover:underline">
          Look up an article
        </Link>
      </p>
    </main>
  );
}
