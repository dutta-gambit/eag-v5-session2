import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { validate, validateAgainstTabs, formatErrors } from "../schema.js";
import { extractJson } from "../triage.js";

const schema = JSON.parse(
  await readFile(new URL("../schema.json", import.meta.url), "utf8")
);

const goodPlan = {
  summary: "You have a lot of duplicate tabs and some research scattered around.",
  groups: [
    { name: "Code", tabIds: [1, 2], reason: "Both are GitHub pages." },
    { name: "Reading", tabIds: [3], reason: "One article to read." },
  ],
  close: [{ tabId: 2, reason: "Duplicate of tab 1." }],
  focusPlan: [
    { step: 1, action: "Close the duplicate GitHub tab." },
    { step: 2, action: "Read the article, then close it." },
  ],
};

const tabs = [
  { id: 1, title: "GitHub", url: "https://github.com" },
  { id: 2, title: "GitHub", url: "https://github.com" },
  { id: 3, title: "Article", url: "https://example.com" },
];

test("accepts a valid plan", () => {
  const r = validate(goodPlan, schema);
  assert.equal(r.valid, true, formatErrors(r.errors));
});

test("rejects missing required property", () => {
  const bad = { ...goodPlan };
  delete bad.summary;
  const r = validate(bad, schema);
  assert.equal(r.valid, false);
  assert.ok(r.errors.some((e) => e.path === "$.summary"));
});

test("rejects wrong type", () => {
  const bad = { ...goodPlan, groups: "not an array" };
  const r = validate(bad, schema);
  assert.equal(r.valid, false);
  assert.ok(r.errors.some((e) => e.message.includes("expected array")));
});

test("rejects additional properties", () => {
  const bad = { ...goodPlan, extra: true };
  const r = validate(bad, schema);
  assert.equal(r.valid, false);
  assert.ok(r.errors.some((e) => e.message.includes("additional property")));
});

test("rejects non-integer tab id", () => {
  const bad = structuredClone(goodPlan);
  bad.groups[0].tabIds = ["1"];
  const r = validate(bad, schema);
  assert.equal(r.valid, false);
});

test("rejects empty groups array", () => {
  const bad = { ...goodPlan, groups: [] };
  const r = validate(bad, schema);
  assert.equal(r.valid, false);
  assert.ok(r.errors.some((e) => e.message.includes("minItems")));
});

test("semantic check catches invented tab ids", () => {
  const bad = structuredClone(goodPlan);
  bad.close[0].tabId = 999;
  const r = validateAgainstTabs(bad, tabs);
  assert.equal(r.valid, false);
  assert.ok(r.errors.some((e) => e.message.includes("999")));
});

test("semantic check passes for real ids", () => {
  const r = validateAgainstTabs(goodPlan, tabs);
  assert.equal(r.valid, true, formatErrors(r.errors));
});

test("extractJson handles bare JSON", () => {
  const r = extractJson(JSON.stringify(goodPlan));
  assert.equal(r.ok, true);
});

test("extractJson handles fenced JSON", () => {
  const r = extractJson("```json\n" + JSON.stringify(goodPlan) + "\n```");
  assert.equal(r.ok, true);
});

test("extractJson handles prose around JSON", () => {
  const r = extractJson("Here is the plan:\n" + JSON.stringify(goodPlan) + "\nHope that helps!");
  assert.equal(r.ok, true);
});

test("extractJson fails on garbage", () => {
  const r = extractJson("I cannot help with that.");
  assert.equal(r.ok, false);
});
