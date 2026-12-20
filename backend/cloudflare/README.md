# Cloudflare API (D1)

This is the new API foundation. It is separate from the current AWS deployment and does not read or modify the production S3 bucket.

## Runtime

- Cloudflare Workers: API runtime
- Cloudflare D1: users, room membership, invite-code hashes, and Room JSON snapshots
- Firebase Authentication: Google sign-in; the Worker verifies Firebase ID tokens

The existing Room document is retained as JSON in D1 for the first migration step. User identity is Firebase UID based; device IDs are not accepted as authentication or membership proof. R2 is intentionally not used for transactional Room data.

## Configure and run

1. Create a Firebase project and enable Google sign-in in Firebase Authentication.
2. Create a D1 database and replace the ID and Firebase project ID in `wrangler.toml`.
3. Apply the initial migration and run the Worker locally:

   ```sh
   npm install
   npm run db:local
   npm run dev
   ```

4. Set `ALLOWED_ORIGIN` to the exact web origin before deployment. Keep development and production databases separate.

## Initial routes

- `GET /health`: liveness check
- `GET /v1/me`: authenticated profile and Room memberships
- `POST /v1/rooms`: create a Room; request `{ "name": "..." }`
- `POST /v1/rooms/join`: join by invite code; request `{ "inviteCode": "..." }`
- `GET /v1/rooms/:roomId`: read a Room only as a member
- `PUT /v1/rooms/:roomId`: update a Room with `{ "expectedVersion": n, "data": { ... } }`

All `/v1` routes require `Authorization: Bearer <Firebase ID token>`. The current web client is not connected to these routes yet. Migration tooling, rate limiting for invite attempts, and production deployment configuration remain separate work before switching users.
