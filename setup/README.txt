PayNPrint ATM - Firebase Preview Setup Helper (Windows 11)
1. Extract ALL files. Double-click CONNECT-FIREBASE.cmd.
2. It finds the correct key in Downloads or lets you select a JSON file.
   The helper refuses keys from any other project or account without uploading them.
3. Confirm direct CLI upload. Sign into Vercel if requested.
   If Node.js / Vercel CLI is unavailable, you may use the verified-copy fallback
   or install Node.js from https://nodejs.org/en/download and run again.
4. When setup says DONE, tell ChatGPT DONE so we can redeploy and test the backend.
5. No billing, production, or role changes. Never share the JSON in Chat.
Official CLI sends the verified JSON on stdin to the fixed project:
pay-n-print, Preview, only-atm-v2, ATM_FIREBASE_SERVICE_ACCOUNT.
The local key stays on your computer. Keep it secure. After verified deployment,
remove the local private key from Downloads or move it to a secure private vault.
If the matching key was not downloaded, the helper opens the official Cloud
Console. Choose paynprint-preview-backend > Keys > Add key > Create new key > JSON.
