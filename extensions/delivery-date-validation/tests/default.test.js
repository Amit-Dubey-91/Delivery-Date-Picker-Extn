import path from "path";
import fs from "fs";
import { describe, beforeAll, test, expect } from "vitest";
import {
  buildFunction,
  getFunctionInfo,
  loadSchema,
  loadInputQuery,
  loadFixture,
  validateTestAssets,
  runFunction,
} from "@shopify/shopify-function-test-helpers";
import { cartValidationsGenerateRun } from "../src/cart_validations_generate_run.js";
import { addDays } from "../src/delivery_date_rules.js";
import { getStoreTodayDate } from "../../delivery-date-picker/src/deliveryDateUtils.js";

function makeInput({
  step = "CHECKOUT_INTERACTION",
  selectedDate = null,
  todayDate = "2026-11-27",
  config = { processingDays: 2, maxDaysAhead: 30, holidays: [] },
} = {}) {
  return {
    buyerJourney: { step },
    cart: {
      attribute: selectedDate !== null ? { value: selectedDate } : null,
    },
    shop: {
      localTime: { date: todayDate },
      metafield: config !== null ? { jsonValue: config } : null,
    },
  };
}

describe("Function Integration Tests (WASM)", () => {
  let schema;
  let functionDir;
  let functionInfo;
  let schemaPath;
  let targeting;
  let functionRunnerPath;
  let wasmPath;

  beforeAll(async () => {
    functionDir = path.dirname(__dirname);
    await buildFunction(functionDir);
    functionInfo = await getFunctionInfo(functionDir);
    ({ schemaPath, functionRunnerPath, wasmPath, targeting } = functionInfo);
    schema = await loadSchema(schemaPath);
  }, 45000);

  const fixturesDir = path.join(__dirname, "fixtures");
  const fixtureFiles = fs
    .readdirSync(fixturesDir)
    .filter((file) => file.endsWith(".json"))
    .map((file) => path.join(fixturesDir, file));

  fixtureFiles.forEach((fixtureFile) => {
    test(`runs ${path.relative(fixturesDir, fixtureFile)}`, async () => {
      const fixture = await loadFixture(fixtureFile);
      const targetInputQueryPath = targeting[fixture.target].inputQueryPath;
      const inputQueryAST = await loadInputQuery(targetInputQueryPath);

      const validationResult = await validateTestAssets({
        schema,
        fixture,
        inputQueryAST,
      });
      expect(validationResult.inputQuery.errors).toEqual([]);
      expect(validationResult.inputFixture.errors).toEqual([]);
      expect(validationResult.outputFixture.errors).toEqual([]);

      const runResult = await runFunction(
        fixture,
        functionRunnerPath,
        wasmPath,
        targetInputQueryPath,
        schemaPath,
      );
      expect(runResult.error).toBeNull();
      expect(runResult.result.output).toEqual(fixture.expectedOutput);
    }, 10000);
  });
});

describe("Delivery Date Validation Rules", () => {
  test("1. rejects when no delivery date is selected during checkout", () => {
    const result = cartValidationsGenerateRun(
      makeInput({ step: "CHECKOUT_COMPLETION", selectedDate: null }),
    );
    expect(result.operations[0].validationAdd.errors).toHaveLength(1);
    expect(result.operations[0].validationAdd.errors[0].target).toBe("$.cart");
  });

  test("2. accepts a valid delivery date", () => {
    // 2026-11-27 (Fri) + 3 days = 2026-11-30 (Mon)
    const result = cartValidationsGenerateRun(
      makeInput({ selectedDate: "2026-11-30", todayDate: "2026-11-27" }),
    );
    expect(result.operations[0].validationAdd.errors).toEqual([]);
  });

  test("3. rejects a date before the processing cutoff", () => {
    // today 2026-11-27 + 2 processingDays => earliest is 2026-11-29 (Sun), 2026-11-28 is too early
    const result = cartValidationsGenerateRun(
      makeInput({ selectedDate: "2026-11-28", todayDate: "2026-11-27" }),
    );
    expect(result.operations[0].validationAdd.errors).toHaveLength(1);
    expect(result.operations[0].validationAdd.errors[0].message).toContain(
      "2026-11-29",
    );
  });

  test("4. rejects a Sunday even when within the allowed window", () => {
    // 2026-11-29 is Sunday; today is 2026-11-27
    const result = cartValidationsGenerateRun(
      makeInput({ selectedDate: "2026-11-29", todayDate: "2026-11-27" }),
    );
    expect(result.operations[0].validationAdd.errors).toHaveLength(1);
    expect(result.operations[0].validationAdd.errors[0].message).toContain(
      "Sundays",
    );
  });

  test("5. rejects a configured holiday", () => {
    const result = cartValidationsGenerateRun(
      makeInput({
        selectedDate: "2026-12-25",
        todayDate: "2026-12-10",
        config: {
          processingDays: 2,
          maxDaysAhead: 30,
          holidays: ["2026-12-25"],
        },
      }),
    );
    expect(result.operations[0].validationAdd.errors).toHaveLength(1);
    expect(result.operations[0].validationAdd.errors[0].message).toContain(
      "holiday",
    );
  });

  test("6. rejects a date more than 30 days ahead", () => {
    // 2026-11-27 + 31 days = 2026-12-28 (Mon)
    const result = cartValidationsGenerateRun(
      makeInput({ selectedDate: "2026-12-28", todayDate: "2026-11-27" }),
    );
    expect(result.operations[0].validationAdd.errors).toHaveLength(1);
    expect(result.operations[0].validationAdd.errors[0].message).toContain(
      "30 days",
    );
  });

  test("7. accepts a date exactly at the 30-day boundary", () => {
    // 2026-11-26 (Thu) + 30 days = 2026-12-26 (Sat)
    const result = cartValidationsGenerateRun(
      makeInput({ selectedDate: "2026-12-26", todayDate: "2026-11-26" }),
    );
    expect(result.operations[0].validationAdd.errors).toEqual([]);
  });

  test("8. accepts a date exactly at the processing-day boundary", () => {
    // 2026-11-26 (Thu) + 2 processingDays = 2026-11-28 (Sat)
    const result = cartValidationsGenerateRun(
      makeInput({ selectedDate: "2026-11-28", todayDate: "2026-11-26" }),
    );
    expect(result.operations[0].validationAdd.errors).toEqual([]);
  });

  test("9. handles leap-year dates accurately and rejects Feb 29 on non-leap years", () => {
    // 2028 is a leap year: 2028-02-27 (Sun) + 2 days = 2028-02-29 (Tue) -> valid
    const leapValid = cartValidationsGenerateRun(
      makeInput({ selectedDate: "2028-02-29", todayDate: "2028-02-27" }),
    );
    expect(leapValid.operations[0].validationAdd.errors).toEqual([]);

    // 2027 is NOT a leap year: 2027-02-29 is invalid calendar date
    const nonLeapInvalid = cartValidationsGenerateRun(
      makeInput({ selectedDate: "2027-02-29", todayDate: "2027-02-26" }),
    );
    expect(nonLeapInvalid.operations[0].validationAdd.errors).toHaveLength(1);

    // Calendar math across Feb 28 in leap vs non-leap year
    expect(addDays("2028-02-28", 2)).toBe("2028-03-01");
    expect(addDays("2027-02-28", 2)).toBe("2027-03-02");
  });

  test("10. handles store timezone (Asia/Kolkata) around UTC midnight boundary", () => {
    // 2026-11-27T18:45:00Z is 2026-11-28 00:15:00 in Asia/Kolkata (+05:30)
    const instant = new Date("2026-11-27T18:45:00.000Z");
    const storeToday = getStoreTodayDate("Asia/Kolkata", instant);
    expect(storeToday).toBe("2026-11-28");

    // In the Function, shop.localTime.date = 2026-11-28 with processingDays=2 => min is 2026-11-30
    // So 2026-11-29 (which would have been valid if today were 2026-11-27) is rejected
    const result = cartValidationsGenerateRun(
      makeInput({ selectedDate: "2026-11-29", todayDate: storeToday }),
    );
    expect(result.operations[0].validationAdd.errors).toHaveLength(1);
  });

  test("remains inactive during CART_INTERACTION", () => {
    const result = cartValidationsGenerateRun(
      makeInput({ step: "CART_INTERACTION", selectedDate: null }),
    );
    expect(result.operations[0].validationAdd.errors).toEqual([]);
  });
});
