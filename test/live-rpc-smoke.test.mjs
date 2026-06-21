import assert from "node:assert/strict";
import test from "node:test";
import { RPCService } from "../dist/services/rpc.js";

test("live RPC smoke: fetch system program account", { skip: process.env.LIVE_RPC_SMOKE !== "1" }, async () => {
  const rpc = new RPCService();
  const account = await rpc.getAccountInfo("11111111111111111111111111111111");

  assert.equal(account?.owner, "NativeLoader1111111111111111111111111111111");
  assert.equal(account?.executable, true);
});
