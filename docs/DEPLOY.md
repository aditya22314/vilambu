# Deploy Vilambu (live preview in ~30 minutes)

You need 4 free accounts: Neon (database), Firebase (phone login), Inngest (reminder jobs), Vercel (hosting).

## 1. Neon — database

1. neon.tech → New project `vilambu`, region **Asia Pacific (Singapore)**.
2. Copy the **pooled** connection string → this is `DATABASE_URL`, and the **direct**
   (unpooled) one → `DATABASE_URL_UNPOOLED` (used only by migrations during the build; the
   Neon integration on Vercel sets it for you).

## 2. Firebase — phone OTP login

1. console.firebase.google.com → Add project `vilambu` (Analytics off).
2. Build → Authentication → Get started → Sign-in method → **Phone** → Enable.
3. Same screen → _Phone numbers for testing_ → add `+91 99999 99999`, code `123456` (no SMS cost while testing).
4. Project settings → General → Your apps → **Web** (`</>`) → register → copy `apiKey`, `authDomain`, `projectId`.
5. Project settings → Service accounts → **Generate new private key** → from the JSON take `project_id`, `client_email`, `private_key`.
6. After step 4 below: Authentication → Settings → Authorised domains → add your `*.vercel.app` domain.
7. **Stop SMS fraud before going live** (bots can trigger paid SMS to premium numbers):
   Authentication → Settings → **SMS region policy → Allow only India (+91)**; App Check →
   register the web app with reCAPTCHA Enterprise and enforce it for Authentication; Billing →
   set a budget alert.
   (Real SMS to non-test numbers needs the Blaze pay-as-you-go plan.)

## 3. Inngest — scheduled reminders

1. app.inngest.com → sign up → Production environment → **Event key** and **Signing key**.
2. After deploy: Apps → Sync new app → `https://<your-domain>/api/inngest`.

## 4. Vercel — hosting

1. vercel.com/new → Import `aditya22314/vilambu` → framework Next.js (build command is picked up from `vercel-build`, which runs migrations then `next build`).
2. Add these Environment Variables, then Deploy:

| Variable                                                        | Value                                                    |
| --------------------------------------------------------------- | -------------------------------------------------------- |
| `DATABASE_URL`                                                  | Neon pooled string                                       |
| `SESSION_SECRET`                                                | output of `openssl rand -base64 32`                      |
| `NEXT_PUBLIC_APP_URL`                                           | `https://<project>.vercel.app`                           |
| `NEXT_PUBLIC_FIREBASE_API_KEY` / `_AUTH_DOMAIN` / `_PROJECT_ID` | from Firebase web app                                    |
| `FIREBASE_ADMIN_PROJECT_ID` / `_CLIENT_EMAIL` / `_PRIVATE_KEY`  | from service-account JSON (paste the key with its `\n`s) |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY`                        | output of `npx web-push generate-vapid-keys`             |
| `VAPID_SUBJECT`                                                 | `mailto:you@example.com`                                 |
| `INNGEST_EVENT_KEY` / `INNGEST_SIGNING_KEY`                     | from Inngest                                             |
| `UPI_ID`                                                        | your UPI ID                                              |
| `SUPPORT_WHATSAPP`                                              | `+91…` your number                                       |
| `ADMIN_PHONES`                                                  | `+91…` your number (gives you /admin)                    |
| `AUTH_DEV_BYPASS`                                               | `false`                                                  |
| `DATABASE_URL_UNPOOLED`                                         | Neon direct (unpooled) string, for migrations            |

Do **not** set `INNGEST_DEV` on Vercel (it would turn off Inngest request signing; the app also
ignores it on production deployments). Security headers and the CSP are set by the app
(`next.config.ts`, `src/proxy.ts`); see `docs/SECURITY_AUDIT.md`.

3. After the first deploy: add the domain to Firebase authorised domains (2.6), sync Inngest (3.2), redeploy.
4. Open the URL on your phone → log in with the test number → you're live.
5. Check `curl -I https://<your-domain>/` shows `content-security-policy` and
   `strict-transport-security`. Before launch, go through "Before launch" in `docs/SECURITY_AUDIT.md`.
