# PayNPrint Only ATM · shop accounts

Open `/atm/admin` to provision a shop. Its verified Google email grants the owner access at `/atm/shop`. One owner may manage several shops. Admins can change rates and suspend a shop or kiosk. Both switches must be on for the customer page to display. These switches control account availability. Printer readiness belongs to the agent integration.

Each creation allocates permanent shop and kiosk IDs and saves both QR destinations in one Firestore transaction. A repeated submission with the same request ID returns the existing account. Reopen the account to download either QR as PNG, or use **Print QR sheet / PDF**. Existing stickers survive price and status changes. The WhatsApp code opens the assigned phone’s chat with a prefilled message containing the kiosk URL. A customer taps **Send**. Automatic replies require a separate WhatsApp Business integration.

## Preview configuration

Use a Firebase preview project with Google sign-in enabled and a Firestore database. Add the preview hostname to Firebase Authentication’s authorized domains. Keep client access to `onlyAtmAccounts` and `onlyAtmProvisionRequests` denied. The Vercel API accesses them with the Admin SDK. On a shared database check that no overlapping wildcard rule permits client access. A separate database can be selected with `ATM_DATABASE_ID`.

Set the following in the Vercel **Preview** environment and redeploy that branch. The project root contains the Vercel API and static pages.

| Variable | Value |
| --- | --- |
| ATM_FIREBASE_PROJECT_ID | Firebase project ID |
| ATM_FIREBASE_API_KEY | Web app's public Firebase API key |
| ATM_FIREBASE_AUTH_DOMAIN | Authorized Firebase auth domain |
| ATM_FIREBASE_SERVICE_ACCOUNT | Service account JSON for the same project, stored as a sensitive server-side variable. It needs Firestore data access and Firebase Auth user-read permission. |
| ATM_SUPER_ADMIN_UIDS | Comma-separated Firebase Auth user UIDs with admin access |
| ATM_PUBLIC_ORIGIN | Stable HTTPS origin that serves this environment’s /print/ routes |
| ATM_DATABASE_ID | Optional named Firestore database. Defaults to (default). |

To bootstrap an admin, sign in with the intended Google account, then copy its UID from Firebase Authentication to the admin UID list. Redeploy to apply changed environment values. For a kiosk intended for customers, set the permanent customer origin *before* creating its account. Point preview accounts at the preview environment.

## Test

Run `npm install` then `npm test` from the repository root. The automated tests exercise the service, HTTP handler and Firestore store using a transaction-aware in-memory database and test identities. For a connected smoke test, create an account in preview, sign in as the assigned owner, download both codes, enable the shop and kiosk, then pause either switch and rescan the original web code.

A4 B&W starts at ₹2 per page in the creation form. An empty colour price disables colour pricing. The customer route displays the shop, rates, A4 size and the 50-page limit. Upload, gateway payment and print-agent dispatch are later stages.
