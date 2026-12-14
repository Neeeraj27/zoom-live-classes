# Live Classes — Zoom Meeting SDK integration (Next.js + Express)

Students and teachers join Zoom classes **inside the website**, using the official Zoom Meeting SDK for Web (v6.10.5). They are not sent to the Zoom app, zoom.us, or an iframe.

```
zoom-live-classes/
├── backend/    Express API: auth, access control, SDK signature, meeting details
└── frontend/   Next.js 14 App Router: /meetings/[meetingId] with the embedded meeting
```

The two apps run independently: backend on port 5000, frontend on port 3000.

---

## 1. How it works

```
Browser (/meetings/85012345678)
  1. POST /api/zoom/meeting-details   → title, passcode, allowed role, user name
  2. POST /api/zoom/signature         → signed JWT (+ ZAK for host)
  3. ZoomMtgEmbedded.init()            (desktop, Component View)
     ZoomMtg.init()                    (mobile/tablet, Client View)
  4. client.join({ signature, meetingNumber, password, userName, zak })
```

* All devices use **Client View** by default: Zoom's full web meeting interface (gallery, self-view, participants, chat, screen share) running inside our page. When the user leaves, it returns them to `/meetings/:id?left=1`.
* **Component View** (`@zoom/meetingsdk/embedded`, a compact embeddable layout, desktop only) is still available with `?view=component`.
* `/meetings/*` is served with `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: credentialless`, which enables SharedArrayBuffer so Zoom can show gallery view. Set `ENABLE_CROSS_ORIGIN_ISOLATION=false` to turn this off.

Inside the meeting, Zoom's own toolbar provides mic and camera on/off, screen share, chat, the participant list and the rest of the standard Zoom controls. Our header adds **Leave class**, plus **End class for all** for hosts.

### Security model

| Rule | Where |
|---|---|
| SDK secret never leaves the server; frontend only gets the signed JWT and the public SDK key | `backend/src/services/zoomSignature.service.js` |
| Signature uses Zoom's current JWT format: `appKey, mn, role, iat, exp, tokenExp` (HS256), lifetime 30 min – 48 h (default 2 h) | same |
| Every Zoom endpoint requires a signed-in user (`Authorization: Bearer …`) | `middleware/authenticate.js` |
| User must be listed for the meeting; only listed teachers can get `role: 1` (else `403 UNAUTHORIZED_HOST`) | `services/meetingAccess.service.js` |
| Meeting number (9–11 digits) and role (0/1) are validated server-side | `utils/validators.js` |
| Rate limits: signature 10/min per user, all `/api` 300 per 15 min per IP | `middleware/rateLimiters.js` |
| CORS allow-list from `FRONTEND_URL`, Helmet headers, 10 kB JSON body limit | `app.js` |
| Passcode is only returned to users authorized for that meeting | `controllers/zoom.controller.js` |

---

## 2. Zoom setup (one time, in the Zoom App Marketplace)

All class meetings must be **created under Acadza's own Zoom account** (the Business plan). Since March 2, 2026, Zoom requires an OBF or ZAK token for SDK apps that join meetings hosted by *other* accounts. Meetings on your own account don't need one.

1. **Meeting SDK credentials.** Go to *Develop → Build App → General App*. Under *Features → Embed*, turn on **Meeting SDK**. Copy the **Client ID** into `ZOOM_MEETING_SDK_KEY` and the **Client Secret** into `ZOOM_MEETING_SDK_SECRET`.
2. **Server-to-Server OAuth app.** This is needed so teachers can *start* classes, and it also supplies live meeting details. Go to *Develop → Build App → Server-to-Server OAuth*, add the scopes `meeting:read:meeting:admin` and `user:read:token:admin`, and activate the app. Copy the Account ID, Client ID and Client Secret into `ZOOM_S2S_*`.
   * Without it, students can still join as participants using the `passcode` in `meetings.json`, but **Start class** returns `HOST_START_NOT_CONFIGURED`.
3. Each teacher who hosts needs a **licensed Zoom user** on the account. Put that user's email in the meeting's `zoomHostUser`.
4. In Zoom account settings, keep **"Allow participants to join from browser"** turned on (otherwise you get error 3603).

---

## 3. Local development

Requirements: **Node.js 20.12 or newer** (22 LTS recommended).

### Backend

```bash
cd backend
npm install
cp .env.example .env          # Windows: copy .env.example .env
# fill in ZOOM_MEETING_SDK_KEY, ZOOM_MEETING_SDK_SECRET, AUTH_JWT_SECRET (≥ 32 chars)
# optional: ZOOM_S2S_ACCOUNT_ID / CLIENT_ID / CLIENT_SECRET for host start
npm run dev                   # http://localhost:5000  (npm start in production)
npm test                      # 15 API tests
```

Check it's running: `curl http://localhost:5000/api/health`

Edit **`backend/data/meetings.json`** and put in a real meeting number from your Zoom account:

```json
[{
  "meetingNumber": "85012345678",
  "title": "JEE Maths – Live Class",
  "hostUserIds": ["teacher-1"],
  "zoomHostUser": "teacher@yourdomain.com",
  "participantUserIds": ["student-1", "student-2"],
  "passcode": ""
}]
```

`participantUserIds` can also be `"*"`, which lets in every signed-in user. `passcode` is only used when the Zoom API isn't configured. Changes to the file are picked up without a restart.

### Frontend

```bash
cd frontend
npm install
cp .env.example .env.local    # Windows: copy .env.example .env.local
npm run dev                   # http://localhost:3000
```

Open http://localhost:3000, sign in with a demo account, and enter the meeting ID. Or go straight to http://localhost:3000/meetings/85012345678.

### Self-hosting the SDK assets (recommended)

By default, the SDK downloads its WebAssembly/media files from `source.zoom.us`. Some school or office networks block that. To serve the files from your own domain:

```bash
npm run zoom:assets           # copies node_modules/@zoom/meetingsdk/dist/{lib,ui} → public/zoom-sdk
# .env.local
NEXT_PUBLIC_ZOOM_ASSET_PATH=/zoom-sdk
```

Re-run `npm run zoom:assets` after every SDK upgrade, because the assets must match the SDK version.

---

## 4. API reference

| Method | Path | Auth | Body | Response |
|---|---|---|---|---|
| GET | `/api/health` | – | – | `{ status, uptimeSeconds, zoom: { sdkConfigured, apiConfigured } }` |
| POST | `/api/zoom/meeting-details` | Bearer | `{ meetingNumber }` | `{ meetingNumber, title, startTime, status, passcode, role, canHost, user }` |
| POST | `/api/zoom/signature` | Bearer | `{ meetingNumber, role }` | `{ signature, sdkKey, meetingNumber, role, expiresAt, zak? }` |
| GET | `/api/auth/me` | Bearer | – | `{ user }` |
| GET | `/api/auth/dev-users` | dev only | – | demo users |
| POST | `/api/auth/dev-login` | dev only | `{ userId }` | `{ token, user }` |

Errors are always returned as `{ "error": { "code": "UNAUTHORIZED_HOST", "message": "…" } }`.

---

## 5. Replacing the auth stub with real Acadza login

Authentication is a **stub** for now: `dev-login` issues an HS256 token for demo users. It is disabled automatically when `NODE_ENV=production`. To connect real login:

1. **Backend:** change `verifyAccessToken()` in `src/services/auth.service.js` to check your real session, for example by verifying a Firebase ID token with `firebase-admin` or validating the Acadza token against its API. It must keep returning `{ id, name, email, role }`.
2. **Access list:** replace `src/services/meetingAccess.service.js` (which reads `meetings.json`) with a lookup in your database or Firestore (meeting → teacher ids, batch/student ids). Keep the same `resolveAccess()` return shape.
3. **Frontend:** change `getToken()` in `app/services/zoomApi.js` to return the real session token, and delete the demo sign-in on `app/page.js`.

Nothing else has to change.

---

## 6. Error handling

| Situation | What the user sees |
|---|---|
| Invalid meeting ID (bad format / unknown / Zoom 3001, 3610, 3706) | "Invalid meeting ID" / "Class not found" |
| Invalid signature (3712) | "Could not verify session" + Try again |
| Expired signature (3705) | Fetches a new signature automatically once, then offers Try again |
| Meeting not started (3008) | "Class has not started yet", retries automatically every 30 s |
| Wrong passcode (3004) | "Incorrect meeting passcode" |
| Camera/mic blocked | Warning before joining, with instructions for re-allowing |
| Unsupported browser (no WebAssembly/WebRTC) | "Browser not supported — use Chrome, Edge or Safari" |
| Offline / network drop | Offline banner; "Reconnecting…" banner while Zoom reconnects; −3000 "Could not reach Zoom" |
| SDK assets fail to load / init fails | "Could not load the meeting" + Try again |
| Student requests host | `403 UNAUTHORIZED_HOST` → "Host access denied" |
| Not enrolled | `403 MEETING_ACCESS_DENIED` → "No access to this class" |
| Too many attempts | `429 RATE_LIMITED` → "Please wait a minute" |

All the mappings are in `frontend/app/services/zoomErrors.js`.

---

## 7. Deployment

**Backend** (any Node host: VM, Render, Railway, ECS…)
* `NODE_ENV=production`, so dev login is off and the server refuses to start with the example `AUTH_JWT_SECRET`.
* `FRONTEND_URL=https://classes.yourdomain.com` (comma-separate multiple origins).
* Behind a load balancer or reverse proxy, set `TRUST_PROXY=1` so rate limiting sees the real client IP.
* Serve over **HTTPS**, terminated at the proxy or platform.
* Run with `npm start` under a process manager (pm2/systemd) or in a container.

**Frontend** (Vercel or `next build && next start`)
* `NEXT_PUBLIC_API_URL=https://api.yourdomain.com`
* **HTTPS is required.** Browsers only allow camera, microphone and screen share on secure origins (plus localhost).
* COOP/COEP headers on `/meetings/*` are on by default (gallery view). If a third-party script you add to that page breaks, set `ENABLE_CROSS_ORIGIN_ISOLATION=false`.

---

## 8. Testing checklist

Prepare: one meeting in `meetings.json` on your Zoom account, the S2S app configured, one teacher and at least two students listed.

**Joining**
- [ ] Teacher signs in → `/meetings/:id` → "Start class" → meeting starts and the teacher is host (host controls visible in Zoom's toolbar).
- [ ] Student joins as participant while the class is running.
- [ ] Student opens the page before the teacher starts → "Class has not started yet" → joins automatically once it starts.
- [ ] 3+ students join at the same time from different browsers or devices.
- [ ] Rejoin after leaving works without reloading the page.

**In-meeting features**
- [ ] Microphone mute/unmute works and other participants hear it.
- [ ] Camera on/off works and other participants see it.
- [ ] Screen sharing works (desktop Chrome, Edge and Safari).
- [ ] Meeting chat sends and receives messages.
- [ ] Participants panel lists everyone.

**Leaving / ending**
- [ ] Student clicks **Leave class** → "You left the class" screen; the teacher sees them leave.
- [ ] Teacher clicks **End class for all** → confirm → every student sees the meeting end.
- [ ] Closing the tab removes the user from the meeting (`leaveOnPageUnload`).

**Security**
- [ ] Not signed in → "Please sign in"; API returns 401 without a token.
- [ ] Non-enrolled user → "No access to this class" (403).
- [ ] Student calls `POST /api/zoom/signature` with `role: 1` → 403 `UNAUTHORIZED_HOST`.
- [ ] `ZOOM_MEETING_SDK_SECRET` does not appear in any network response or in the frontend bundle (search `.next/static`).
- [ ] 11 signature requests within a minute → 429.
- [ ] Request from an origin not in `FRONTEND_URL` → blocked by CORS.

**Errors**
- [ ] Wrong meeting ID → friendly error.
- [ ] Wrong passcode in `meetings.json` (S2S off) → "Incorrect meeting passcode".
- [ ] Camera/mic blocked in site settings → warning shown before joining.
- [ ] Wi-Fi turned off mid-class → "Reconnecting…" banner, then recovers.

**Browsers and devices**
- [ ] Chrome (Windows/macOS), Edge (Windows), Safari (macOS): Component View.
- [ ] Android Chrome and iPhone Safari: Client View fills the screen, and Leave returns to the class page.
- [ ] iPad: Client View.
- [ ] Layout works at 360 px, 768 px and 1440 px widths.

---

## 9. Notes and limitations

* **React 18 / Next 14:** `@zoom/meetingsdk` 6.10.5 requires `react@18.3.1` as a peer dependency, while Next 15/16 App Router require React 19. The project therefore uses Next 14.2 (App Router), the newest combination that matches what Zoom supports.
* **Component View is desktop-first.** Zoom recommends Client View on mobile, and this project switches between them automatically.
* **One meeting per page:** the SDK supports a single session. `app/services/zoomSession.js` prevents double initialization (including React Strict Mode's double mount) and cleans up the client on unmount.
* **External meetings** (hosted outside your Zoom account) would need OBF tokens and Zoom's app review. That isn't implemented here because classes run on your own account.
