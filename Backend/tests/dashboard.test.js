import test from "node:test";
import assert from "node:assert/strict";
import { calculateOfficerBreachRates } from "../src/controllers/dashboard.controller.js";

test("officer rates use all saved level assignments and unique breach records", () => {
  const officers = [
    { id: "l1", name: "Package Engineer", role: "L1_OFFICER" },
    { id: "l2", name: "Project Director", role: "L2_OFFICER" },
    { id: "l3", name: "Chief Engineer", role: "L3_OFFICER" }
  ];
  const grievances = [
    { id: "g1", level1OfficerId: "l1", level2OfficerId: "l2", level3OfficerId: "l3" },
    { id: "g2", level1OfficerId: "l1", level2OfficerId: "l2", level3OfficerId: "l3" }
  ];
  const breaches = [
    { grievanceId: "g1", officerId: "l1" },
    { grievanceId: "g1", officerId: "l1" },
    { grievanceId: "g1", officerId: "l2" },
    { grievanceId: "g1", officerId: "l3" }
  ];

  assert.deepEqual(calculateOfficerBreachRates(officers, grievances, breaches), [
    { officerId: "l3", officerName: "Chief Engineer", role: "L3_OFFICER", total: 2, breached: 1, rate: 0.5 },
    { officerId: "l1", officerName: "Package Engineer", role: "L1_OFFICER", total: 2, breached: 1, rate: 0.5 },
    { officerId: "l2", officerName: "Project Director", role: "L2_OFFICER", total: 2, breached: 1, rate: 0.5 }
  ]);
});

test("the same officer is counted once per grievance even across levels", () => {
  const officers = [{ id: "same", name: "Officer", role: "L1_OFFICER" }];
  const grievances = [{ id: "g1", level1OfficerId: "same", level2OfficerId: "same", level3OfficerId: null }];
  const breaches = [
    { grievanceId: "g1", officerId: "same" },
    { grievanceId: "g1", officerId: "same" }
  ];

  assert.deepEqual(calculateOfficerBreachRates(officers, grievances, breaches), [
    { officerId: "same", officerName: "Officer", role: "L1_OFFICER", total: 1, breached: 1, rate: 1 }
  ]);
});
