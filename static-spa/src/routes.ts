// Copyright The Trilith Authors
// SPDX-License-Identifier: MIT-0

// The routes of the site. Each address that is not one of them is the
// not-found page, shown inside the app.
export type Route = "home" | "about" | "not-found";

export interface Page {
  title: string;
  heading: string;
  text: string;
}

export const pages: Record<Route, Page> = {
  home: {
    title: "Home · Static site",
    heading: "Home",
    text: "A small static site with two pages, built with Vite and plain TypeScript.",
  },
  about: {
    title: "About · Static site",
    heading: "About",
    text: "This page is a second route of the same app. The app renders it in the browser.",
  },
  "not-found": {
    title: "Not found · Static site",
    heading: "404: page not found",
    text: "There is no page at this address. Try one of the links above.",
  },
};

// resolve maps a path to a route. A trailing slash is ignored.
export function resolve(pathname: string): Route {
  const path = pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
  if (path === "/") return "home";
  if (path === "/about") return "about";
  return "not-found";
}
