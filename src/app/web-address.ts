// ABOUTME: Tells whether a model-proposed candidate URL is an http(s) address and so may be rendered as a link.
// ABOUTME: Anything else is shown as plain text: as an href it would resolve to a page of this app or run a script.
export function isWebAddress(url: string): boolean {
  return /^https?:\/\//i.test(url);
}
