// Goes to a page as a fresh visit, forgetting everything the app holds. Used
// on signing out: the router may still remember that "/" sent a signed-in
// reader to their desk, and would leave them there.
export function reloadAt(href: string) {
  window.location.replace(href);
}
