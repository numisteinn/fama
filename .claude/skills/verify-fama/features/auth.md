# Managed sign-in

A User can use a Login link or Sign in with Apple on a configured server. Each sign-in issues a Client token. Logout revokes the token used for that request.

## Sub-features

- A DIY server reports both providers disabled and returns `404` on their sign-in routes.
- A Login link is valid for 15 minutes and can mint a Client token once.
- Apple sign-in checks the identity token and issues a Client token for the Apple Identity.
- Logout revokes one Client token. Other Client tokens for the User still work.

## How to get to it (user POV)

Use the local HTTP API for this check. See [Managed sign-in on the web and iPhone](auth-clients.md) to test the app flows.

## Driving it with preview tools and agent-device

1. Run `fama-verify up --no-worker`. With all auth settings unset, check `GET /api/auth/config` for `{"email":false,"apple":false}`. Send a `POST` to each provider route and check for `404`. Check that the seeded Client token still gets `200` on `GET /api/me`.
2. Run `fama-verify down`. Set `AUTH_EMAIL_MODE=dev` in the local `apps/api/.dev.vars` and run `fama-verify up --no-worker` again. Check that `GET /api/auth/config` enables email.
3. Send `POST /api/auth/email/start` with JSON `{"email":"listener@example.com"}`. Check `202` and save the value of the `x-fama-dev-login-token` response header for the next request.
4. Send `POST /api/auth/email/verify` with JSON `{"token":"<login token>"}`. Check `200`. Use the returned Client token as a Bearer credential and check that `GET /api/me` returns the same User. Send the same verify request again and check for `401`.
5. Sign in again with a new Login link for the same email. Check the User ID is the same. Call `POST /api/auth/logout` with the first Client token and check `204`. Check that `GET /api/me` returns `401` with that token and `200` with the second.
6. Save status codes and User ID comparisons in the evidence directory. Remove token values from any saved output. Run `fama-verify down` and restore the local env file.

## Gotchas

- The dev header is a login secret. Use the isolated local instance and never record the header value in evidence.
- The API route tests use a local RSA key and JWKS fixture. A real Apple sign-in needs an Apple client ID and a build with the entitlement.
