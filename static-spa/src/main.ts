// Copyright The Trilith Authors
// SPDX-License-Identifier: MIT-0

import { pages, resolve, type Route } from "./routes.ts";

const app = document.querySelector<HTMLElement>("#app");
if (!app) throw new Error("the page has no #app element");

// render replaces the content of the app with the page of the route. Text is
// set with textContent, never as HTML.
function render(route: Route): void {
  const page = pages[route];
  document.title = page.title;

  const nav = document.createElement("nav");
  for (const [href, label] of [
    ["/", "Home"],
    ["/about", "About"],
  ] as const) {
    const link = document.createElement("a");
    link.href = href;
    link.textContent = label;
    nav.append(link);
  }

  const heading = document.createElement("h1");
  heading.textContent = page.heading;
  const text = document.createElement("p");
  text.textContent = page.text;

  app!.replaceChildren(nav, heading, text);
}

function show(url: string): void {
  render(resolve(new URL(url, location.href).pathname));
}

// Links to this site are handled here, so that the page does not reload.
document.addEventListener("click", (event) => {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
    return;
  }
  const link = (event.target as Element | null)?.closest<HTMLAnchorElement>("a[href]");
  if (!link || link.origin !== location.origin || (link.target && link.target !== "_self")) return;
  event.preventDefault();
  history.pushState(null, "", link.href);
  show(link.href);
});

window.addEventListener("popstate", () => show(location.href));

show(location.href);
