// ABOUTME: Seed-list segment layout — titles the page with the topic, which the client-rendered page cannot export.
// ABOUTME: Renders children unchanged; an unknown topic falls back to a generic title.
import type { Metadata } from "next";
import { SEED_TOPICS } from "@/ingest/seed-topics";

export async function generateMetadata({ params }: { params: Promise<{ topic: string }> }): Promise<Metadata> {
  const { topic } = await params;
  const known = Object.hasOwn(SEED_TOPICS, topic) ? SEED_TOPICS[topic] : undefined;
  return { title: known ? `${known.title} seed list` : "Seed list" };
}

export default function SeedListLayout({ children }: { children: React.ReactNode }) {
  return children;
}
