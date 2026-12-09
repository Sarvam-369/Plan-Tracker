# Plan Tracker

A mobile-friendly PWA for the "24-hour plan vs. actual schedule & focus tracker" Google Sheet.
View and edit time blocks, top-3 priorities, the end-of-day reflection, the To-Do List, Important Dates and Notes tabs; edits sync back to the sheet.

- **No build step.** Plain HTML, CSS and JS. Host the folder on any static host (GitHub Pages works).
- **Backend:** a small Google Apps Script web app bound to the sheet (`apps-script/PlanTracker.gs`). Requests carry a shared token.
- **Offline:** the app shell is cached by a service worker, the last data is kept on the device, and edits made offline are queued and sent when you're back online.
- **New day:** archives the current day into a `History` tab (created on first use), then clears actuals for a fresh day.

## Setup

1. Open the sheet, then **Extensions → Apps Script**.
2. Paste `apps-script/PlanTracker.gs` into `Code.gs`, set `TOKEN` to a long random string, and save.
3. **Deploy → New deployment → Web app**. Execute as **Me**, access **Anyone**. Authorize when asked.
4. Copy the web app URL (ends in `/exec`).
5. Open the app, go to **Settings**, paste the URL and the token, and tap **Save & connect**.
6. Install it: on Android Chrome use **Add to Home screen / Install app**; on iPhone Safari use **Share → Add to Home Screen**.

If you edit `Code.gs` later, use **Deploy → Manage deployments → Edit → New version** so the URL stays the same.

## Sheet cells used

Tab `Daily schedule`: `C3` date, `K6:L8` priorities, rows `10–33` hourly blocks (B time, C category, D planned,
E actual, F status, G focus, H alignment formula — never written, I notes), `L11:L15` reflection.
All summary cells in the sheet are formulas and keep working.
