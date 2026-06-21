import assert from "node:assert/strict";
import test from "node:test";
import { parseTransaction } from "../dist/services/transaction.js";
import { simulateTransaction } from "../dist/tools/simulate.js";

function readJson(result) {
  return JSON.parse(result.content[0].text);
}

test("parseTransaction rejects oversized transaction input", () => {
  assert.throws(
    () => parseTransaction("A".repeat(200_001)),
    /Transaction input exceeds/
  );
});

test("simulateTransaction truncates long log output with metadata", async () => {
  const rpc = {
    async simulateTransaction() {
      return {
        success: true,
        error: null,
        logs: Array.from({ length: 125 }, (_, index) => `log ${index}`),
        unitsConsumed: 100,
        transactionType: "legacy",
        encoding: "base64",
      };
    },
  };

  const body = readJson(
    await simulateTransaction(
      {
        transaction: "fixture",
      },
      { rpc, maxLogs: 10 }
    )
  );

  assert.equal(body.ok, true);
  assert.equal(body.data.logs.length, 10);
  assert.deepEqual(body.data.logs_truncated, {
    original_count: 125,
    returned_count: 10,
  });
});
