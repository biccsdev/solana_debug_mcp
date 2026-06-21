import assert from "node:assert/strict";
import test from "node:test";
import { PublicKey } from "@solana/web3.js";
import { analyzeLogs } from "../dist/services/analyzer.js";
import { decodeAccount } from "../dist/tools/decode.js";
import { pdaVerify } from "../dist/tools/pda.js";

function readJson(result) {
  return JSON.parse(result.content[0].text);
}

test("decodeAccount reports owner mismatch without live RPC", async () => {
  const expectedOwner = new PublicKey("11111111111111111111111111111111");
  const actualOwner = PublicKey.unique();
  const account = PublicKey.unique();
  const rpc = {
    async getAccountInfo(address) {
      assert.equal(address, account.toBase58());
      return {
        lamports: 2_000_000_000,
        owner: actualOwner.toBase58(),
        executable: false,
        rentEpoch: 0,
        data: Buffer.alloc(42),
      };
    },
  };

  const body = readJson(
    await decodeAccount(
      {
        address: account.toBase58(),
        program_id: expectedOwner.toBase58(),
      },
      { rpc }
    )
  );

  assert.equal(body.ok, true);
  assert.equal(body.data.owner_matches_program_id, false);
  assert.deepEqual(body.data.owner_mismatch, {
    expected: expectedOwner.toBase58(),
    actual: actualOwner.toBase58(),
  });
  assert.equal(body.data.data.sol_balance, 2);
  assert.equal(body.data.data.data_length, 42);
});

test("pdaVerify supports typed seeds and injected RPC", async () => {
  const programId = PublicKey.unique();
  const pubkeySeed = PublicKey.unique();
  const seeds = [
    { type: "utf8", value: "state" },
    { type: "pubkey", value: pubkeySeed.toBase58() },
    { type: "hex", value: "0102" },
    { type: "base64", value: Buffer.from("tail").toString("base64") },
  ];
  const expectedSeedBuffers = [
    Buffer.from("state"),
    pubkeySeed.toBuffer(),
    Buffer.from("0102", "hex"),
    Buffer.from("tail"),
  ];
  const [expectedAddress, expectedBump] = PublicKey.findProgramAddressSync(
    expectedSeedBuffers,
    programId
  );
  const rpc = {
    async getAccountInfo(address) {
      assert.equal(address, expectedAddress.toBase58());
      return null;
    },
  };

  const body = readJson(
    await pdaVerify(
      {
        program_id: programId.toBase58(),
        seeds,
      },
      { rpc }
    )
  );

  assert.equal(body.ok, true);
  assert.equal(body.data.address, expectedAddress.toBase58());
  assert.equal(body.data.bump, expectedBump);
  assert.equal(body.data.exists, false);
});

test("analyzeLogs extracts failed instruction and custom Anchor error", () => {
  const analysis = analyzeLogs([
    "Program 11111111111111111111111111111111 invoke [1]",
    "Program log: Instruction: Initialize",
    "Program 11111111111111111111111111111111 failed: custom program error: 0x7d0",
  ]);

  assert.equal(analysis.failedInstruction, 0);
  assert.equal(analysis.errorCode, "0x7d0");
  assert.equal(analysis.errorType, "custom");
});

test("analyzeLogs recognizes signature failures case-insensitively", () => {
  const analysis = analyzeLogs([
    "Transaction simulation failed: Missing required signature for account: 11111111111111111111111111111111",
  ]);

  assert.equal(analysis.errorType, "signature");
});
