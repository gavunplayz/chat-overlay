# Chat Overlay

A personal combined YouTube + Twitch chat browser-source overlay.

## Current first draft

- Firebase email/password authentication.
- One independent overlay project per account.
- Realtime Database-backed settings and message feed.
- Transparent browser-source page at `overlay.html?id=PROJECT_ID`.
- Manager preview, test messages, role badge/color settings, and display controls.
- YouTube and Twitch connection UI placeholders.

**Important:** Real YouTube/Twitch chat ingestion and OAuth are not active yet. The current preview uses test messages. Platform integrations need a secure server-side component for OAuth tokens and live chat connections; secrets must never be placed in browser JavaScript.

## Run locally / deploy

Serve the repository over HTTPS (for example GitHub Pages). ES modules and Firebase Authentication require a web server; opening the HTML files directly from disk will not work.

In Firebase Console:
1. Enable **Authentication → Email/Password**.
2. Add your deployed website domain under Authentication → Settings → Authorized domains.
3. Create/enable the Realtime Database.
4. Apply the rules below.

## Suggested Realtime Database rules

The manager's private project index is readable/writable only by its owner. Public overlay settings and messages are readable by browser sources. Authenticated users can write only to projects they own. The owner index and public project paths must be kept in sync by trusted server logic before production use.

```json
{
  "rules": {
    "userProjects": {
      "$uid": {
        ".read": "auth != null && auth.uid === $uid",
        ".write": "auth != null && auth.uid === $uid"
      }
    },
    "projectOwners": {
      "$projectId": {
        ".read": false,
        ".write": "auth != null && root.child('userProjects').child(auth.uid).child($projectId).exists()"
      }
    },
    "publicOverlays": {
      "$projectId": {
        "settings": {
          ".read": true,
          ".write": "auth != null && root.child('userProjects').child(auth.uid).child($projectId).exists()"
        },
        "messages": {
          ".read": true,
          ".write": "auth != null && root.child('userProjects').child(auth.uid).child($projectId).exists()"
        }
      }
    }
  }
}
```

These are a development starting point, not a complete production authorization design. In particular, test rules in the Firebase Rules Simulator and move project creation/ownership checks and platform message ingestion to trusted server code before public launch. The browser-source URL is intentionally public so OBS/Streamlabs can read it; anyone with the URL can view that overlay.

## Next development stages

1. Secure YouTube and Twitch OAuth connections.
2. Server-side chat ingestion and normalized message format.
3. Map platform roles/badges to configurable role styles.
4. Message moderation, filtering, emote support, and reconnect handling.
5. Overlay URL rotation and production-grade database rules.
