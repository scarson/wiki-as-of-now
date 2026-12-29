// ABOUTME: Exercises the signed-in home page's research directions.
// ABOUTME: The destination offers selection and enqueue controls for eligible claims.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import Home from "../../src/app/page";

vi.mock("../../src/app/auth-state", () => ({ useBrowseAuthState: () => ({ status: "authenticated" }) }));

it("links signed-in readers to the queue for research requests", () => {
  expect(renderToStaticMarkup(createElement(Home))).toMatch(/href="\/queue"[^>]*>easy-win lane<\/a>/);
});
