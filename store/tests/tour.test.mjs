import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { tourSteps } from "../tour.js";

const visits = JSON.parse(fs.readFileSync(new URL("../seed-visits.json", import.meta.url)));

test("the replay's steps are read from the saved visit, in order, and end on what the store learned", () => {
  const visit = visits.find((v) => v.outcome === "stopped_missing_information");
  const gap = { product_id: "OAW-DOCK-04", title: "Demo Dock Duo", field: "max_displays_4k60", visits: 2, without_order: 2, listed_now: false };
  const steps = tourSteps(visit, visit.trajectory, gap);
  assert.deepEqual(steps.map((s) => s.who), ["Shopper", "Buyer's agent", "Buyer's agent", "Buyer's agent", "Buyer's agent", "This store", "This store"]);
  assert.match(steps[0].title, /two 4K 60 Hz displays/);
  assert.equal(steps[1].detail, "The store's tool returned 4 products.");
  assert.deepEqual(steps[2].pill, ["Store could not say", "warn"]);
  assert.match(steps[2].detail, /“Displays at 4K 60 Hz” is not listed/);
  assert.equal(steps[3].detail, "Displays at 4K 60 Hz: the shopper needs 2, this one has 1.");
  assert.deepEqual(steps[4].pill, ["Left with nothing", "fail"]);
  assert.equal(steps[5].detail, "3 of 3 answers in it match what the store's tools gave.");
  assert.equal(steps[6].detail, "2 agent visits needed it. 2 left without an order.");
});

test("a visit that placed an order replays without a missing spec", () => {
  const visit = visits.find((v) => v.outcome === "ordered");
  const steps = tourSteps(visit, visit.trajectory, undefined);
  assert.equal(steps.at(-1).who, "This store");
  assert.ok(steps.some((s) => s.pill?.[0] === "Order placed"));
});
