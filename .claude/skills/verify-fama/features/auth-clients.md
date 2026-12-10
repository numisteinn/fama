# Managed sign-in on the web and iPhone

On a managed server, a User can request a Login link in Feed & Settings on the web or Settings on the iPhone. The iPhone app also offers Sign in with Apple when the server and build support it. A DIY server still uses the existing Server URL, API token and QR connect flow.

## Sub-features

- Feed & Settings checks the server's sign-in methods when it opens. A saved Client token can load Episodes before that screen opens.
- A Login link opens the Library. The web clears the link token from the address bar. The iPhone checks the new Client token against `GET /api/me` before it saves the connection.
- Sign out revokes the current Client token and removes it from the device.

## How to get to it (user POV)

Open **Feed & Settings** on the web or **Settings** on the iPhone. On the iPhone, enter the managed **Server URL** first if the field is empty. Select **Send sign-in link** and open the link from your email. Select **Sign out** on the same screen to end the session.

## Driving it with preview tools and agent-device

1. Start an isolated instance with `AUTH_EMAIL_MODE=dev` in `apps/api/.dev.vars` and `fama-verify up --no-worker`. Use an incognito preview tab with empty storage. Wait for the first Library request to get 401 and open Feed & Settings. Check for **Send sign-in link** and the manual connection form.
2. Enter an email and select **Send sign-in link**. Check the confirmation. Read the `x-fama-dev-login-token` header from the response to that request. Open `/auth?token=<login token>` in the same tab. Confirm the address is clean and the Library loads. Check that `GET /api/me` with the stored Client token returns `200`.
3. Open Feed & Settings and select **Sign out**. Confirm the sign-in form returns and the prior Client token now returns `401` on `GET /api/me`.
4. Use `device_open` and its `agent-device` command for the iPhone. Record the old server and connection. Open Settings, enter the local Server URL if needed, and leave the field. Send a sign-in link and check the confirmation. Open a fresh `fama://auth?token=<login token>` using `agent-device open dev.fama.app <link>`. Confirm the Library opens. Check `GET /api/me`, then sign out and check revocation. Restore the old connection and close the device.
5. On an instance with both methods off, load a tab that has the seeded Client token. Check the network log for `GET /api/episodes` and zero `GET /api/auth/config` requests before Feed & Settings opens. Open Feed & Settings and check the manual form. On iPhone, check the manual form and open the setup QR link as in [Phone connect](phone-connect.md).

## Gotchas

- The dev mode sends no mail. Keep Login link and Client token values out of screenshots, saved network output and logs.
- M2 links use `/auth?token=…` on the web and `fama://auth?token=…` on iPhone. An iPhone link with no server uses the server from the last sign-in request for up to 15 minutes. With no pending request, it uses the saved Server URL.
- Real Sign in with Apple needs the server's allowed Apple client ID and an iOS build made with `FAMA_APPLE_SIGN_IN=1` and a matching entitlement.
