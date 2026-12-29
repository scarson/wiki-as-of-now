// ABOUTME: Queue segment layout — supplies the page title, which the client-rendered lane page cannot export.
// ABOUTME: Renders children unchanged; nested routes override the title with their own.
import type { Metadata } from "next";

export const metadata: Metadata = { title: { default: "Easy-win lane", template: "%s · WikiAsOfNow" } };

export default function QueueLayout({ children }: { children: React.ReactNode }) {
  return children;
}
