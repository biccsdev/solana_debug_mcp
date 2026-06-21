# User Stories

## 1. Debug a Failing Anchor Transaction

As a Solana developer, I have a serialized transaction that fails during simulation, but the raw logs are noisy.

I use `simulate_transaction` to:

- Simulate the serialized transaction against my configured RPC.
- See whether it is legacy or versioned.
- Get truncated logs with metadata when output is large.
- Extract custom program error codes from logs.
- Jump from the error code to `anchor_error_lookup`.

Outcome: I can move from “transaction failed” to a concrete likely cause, such as a constraint violation, missing signer, wrong PDA seed, or custom Anchor error.

## 2. Inspect an Account Without Writing a Script

As a builder integrating with a Solana program, I have an account address and program ID, and I want to know what is inside it.

I use `decode_account` to:

- Fetch lamports, owner, executable flag, and data length.
- Verify that the account owner matches the expected program ID.
- Fetch and use the on-chain Anchor IDL when available.
- Decode supported Anchor account fields.

Outcome: I can inspect account state from my MCP client without creating a one-off TypeScript script.

## 3. Decode an Instruction Payload

As a protocol integrator, I have a serialized transaction and need to understand which instruction was sent to a program.

I use `decode_instruction` to:

- Inspect all instructions or a specific instruction index.
- See program IDs, account metas, signer/writable flags, and raw instruction data.
- Fetch the program IDL and decode supported Anchor instruction args.

Outcome: I can understand transaction intent without manually unpacking discriminators and Borsh fields.

## 4. Verify PDA Seeds

As a Solana developer debugging an Anchor `ConstraintSeeds` error, I need to confirm whether my client is deriving the same PDA as the program.

I use `pda_verify` with typed seeds:

- `utf8`
- `pubkey`
- `hex`
- `base64`

Outcome: I get the derived PDA, bump, and whether that account exists on chain.

## 5. Look Up Custom Program Errors

As a developer seeing `custom program error: 0x1771`, I want to know whether this is a built-in Anchor error or a custom program error.

I use `anchor_error_lookup` to:

- Parse decimal or hex error codes.
- Resolve built-in Anchor framework errors.
- Fetch the program IDL and resolve custom IDL errors when available.

Outcome: I can turn opaque numeric errors into names, messages, and next debugging steps.
