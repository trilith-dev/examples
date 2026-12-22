// Copyright The Trilith Authors
// SPDX-License-Identifier: MIT-0

import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { pages, resolve } from "../src/routes.ts";

const dist = fileURLToPath(new URL("../dist/", import.meta.url));

test("the home page and the about page are their own routes", () => {
  assert.equal(resolve("/"), "home");
  assert.equal(resolve("/about"), "about");
  assert.equal(resolve("/about/"), "about", "a trailing slash is the same page");
  assert.equal(pages.home.heading, "Home");
  assert.equal(pages.about.heading, "About");
  assert.notEqual(pages.home.title, pages.about.title);
});

test("any other address is the not-found page inside the app", () => {
  for (const path of ["/missing", "/about/more", "/Home", "/index.html", "/about//"]) {
    assert.equal(resolve(path), "not-found", path);
  }
  assert.equal(pages["not-found"].heading, "404: page not found");
  assert.match(pages["not-found"].text, /no page at this address/);
});

test("the built page loads the app as a file, not inline", async () => {
  const html = await readFile(`${dist}index.html`, "utf8");
  assert.match(html, /<main id="app"><\/main>/);
  assert.match(html, /<script type="module" crossorigin src="\/assets\/index-[\w-]+\.js"><\/script>/);
  assert.ok(existsSync(`${dist}${html.match(/src="(\/assets\/[^"]+)"/)?.[1].slice(1)}`), "the script exists");
  assert.doesNotMatch(html, /<script(?![^>]*\ssrc=)/, "no inline script");
  assert.doesNotMatch(html, /<style/, "no inline style");
  assert.doesNotMatch(html, /\sstyle="/, "no style attribute");
});

test("the content security policy has no unsafe-inline and is the same everywhere", async () => {
  const html = await readFile(`${dist}index.html`, "utf8");
  const meta = html.match(/http-equiv="Content-Security-Policy"\s+content="([^"]+)"/)?.[1];
  assert.ok(meta, "the page carries the policy");

  const headers = await readFile(`${dist}_headers`, "utf8");
  const header = headers.match(/^\s+Content-Security-Policy: (.+)$/m)?.[1];
  assert.equal(header, meta, "_headers and the page carry the same policy");

  assert.doesNotMatch(meta, /unsafe-inline|unsafe-eval|unsafe-hashes/);
  assert.doesNotMatch(meta, /\*/, "no wildcard source");
  const names = meta.split(";").map((d) => d.trim().split(/\s+/)[0]);
  for (const name of ["default-src", "script-src", "style-src", "object-src", "base-uri", "form-action"]) {
    assert.ok(names.includes(name), `${name} is set`);
  }
  assert.match(meta, /script-src 'self'/);
  assert.match(meta, /style-src 'self'/);
});
