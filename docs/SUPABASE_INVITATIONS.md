# Supabase invitation setup

The application handles invited users at `/accept-invite`. This is a separate flow from `/reset-password` and does not ask the invited user to request a recovery email.

For reliable setup across browsers and devices, set the **Invite user** email template in Supabase Dashboard → Authentication → Email Templates to link directly to the app with the invitation token hash:

```html
<a href="https://ev-grid-eta.vercel.app/accept-invite?token_hash={{ .TokenHash }}&type=invite">Accept invitation and set password</a>
```

Use the production site URL if the deployment domain changes. Keep the template's `type=invite` value. The `/accept-invite` page calls `verifyOtp` with that token, obtains the invited user's session, and lets them set a password with `updateUser`. Supabase creates the Auth user when the invitation is sent, so this flow completes that account instead of calling `signUp` again.

The app also supports Supabase's default invitation link, which redirects with a session in the URL fragment, and a PKCE code callback. The token-hash template is the preferred cross-device route because it does not depend on the browser that initiated the invitation.
