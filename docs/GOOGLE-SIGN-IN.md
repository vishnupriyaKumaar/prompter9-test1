# Continue with Google

The sign-in page always shows **Continue with Google**, as ChatGPT and Claude do. It works once
these two things are set up in Vercel. Until then, pressing it explains that Google is not
switched on yet, and email sign-in keeps working.

## 1. Account storage (once)

Accounts live in this site's private Vercel Blob store.

1. In Vercel, open your project > **Storage** > **Create Database** > **Blob**, and connect it
   to the project. Vercel adds `BLOB_READ_WRITE_TOKEN` by itself.
2. Optional: `SESSION_SECRET` in *Settings > Environment Variables*, a long random text (40
   characters or more). Without it, a key is made once and kept in the store. If you set it,
   keep it private: never put it in a `VITE_` variable, the code or a chat.

## 2. A Google OAuth client (5 minutes)

1. Open <https://console.cloud.google.com/>, create or pick a project.
2. **APIs & Services > OAuth consent screen**: choose *External*, app name **Prompter9**, your
   support email, and the logo (`public/icon-512.png`). Under *App domain* fill in:
   - Application home page: `https://<your site>/ai-teleprompter/`
   - Privacy policy: `https://<your site>/privacy/`
   - Terms of service: `https://<your site>/terms/`

   Scopes: `openid`, `email`, `profile` (no sensitive scopes, so no long review). Publish the app.
3. **APIs & Services > Credentials > Create credentials > OAuth client ID** > *Web application*:
   - Authorised JavaScript origins: `https://<your site>`
   - Authorised redirect URIs: `https://<your site>/api/google`
4. Copy the **Client ID** (it ends in `.apps.googleusercontent.com`). No client secret is needed.
5. In Vercel, add `GOOGLE_CLIENT_ID` with that value, and redeploy.

For trying it on your computer with `npm run dev`, also add `http://localhost:5173` as an origin
and `http://localhost:5173/api/google` as a redirect URI.

## How it stays safe

Google's answer is checked on the server: its signature (Google's public keys), audience,
issuer, expiry, a verified email and a one-time number. A short cookie ties the answer to the
browser that asked. Signing in with Google and with email on the same address opens the same
account.
