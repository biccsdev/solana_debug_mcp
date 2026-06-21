import assert from "node:assert/strict";
import test from "node:test";
import { PublicKey } from "@solana/web3.js";
import { RPCService } from "../dist/services/rpc.js";

test("RPCService retries transient getAccountInfo failures", async () => {
  const owner = PublicKey.unique();
  let calls = 0;
  const connection = {
    async getAccountInfo() {
      calls += 1;
      if (calls === 1) {
        throw new Error("429 Too Many Requests");
      }

      return {
        lamports: 1,
        owner,
        executable: false,
        rentEpoch: 0,
        data: Buffer.alloc(0),
      };
    },
  };
  const rpc = new RPCService(undefined, {
    connection,
    retries: 1,
    retryDelayMs: 0,
    timeoutMs: 100,
  });

  const account = await rpc.getAccountInfo(PublicKey.unique().toBase58());

  assert.equal(calls, 2);
  assert.equal(account?.owner, owner.toBase58());
});

test("RPCService times out slow getAccountInfo calls", async () => {
  const connection = {
    async getAccountInfo() {
      await new Promise((resolve) => setTimeout(resolve, 50));
      return null;
    },
  };
  const rpc = new RPCService(undefined, {
    connection,
    retries: 0,
    timeoutMs: 1,
  });

  await assert.rejects(
    () => rpc.getAccountInfo(PublicKey.unique().toBase58()),
    /timed out/
  );
});
