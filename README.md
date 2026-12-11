# Plan Tracker

A mobile-friendly PWA for recording your plan, marking each block done or not, and measuring plan adherence.
Data lives in your Google Sheet; edits in the app sync back to it.

- **No build step.** Plain HTML, CSS and JS. Host the folder on any static host (GitHub Pages works).
- **Backend:** a small Google Apps Script web app bound to the sheet (`apps-script/PlanTracker.gs`). Requests carry a shared token.
- **Offline:** the app shell is cached by a service worker, the last data is kept on the device, and edits made offline are queued and sent when you're back online.
- **Blocks of any length:** each block has a start and an end (15 minutes or 4 hours). Adherence is weighted by minutes.
- **Routine:** new days open empty. Press **Fill from routine** to copy your usual week from the `Routine` tab, or add blocks one by one.

## Sheet tabs (v2)

| Tab | What it holds |
| --- | --- |
| `Schedule Log` | One row per block per day: Date, Start, End, Minutes (formula), Category, Planned Task, Actual Task Done, Status, Reason, Notes, ID |
| `Routine` | Your usual week: Days (Daily, Weekdays, Mon-Sat, Mon, Wed...), Start, End, Category, Task, Counts (No = not counted, like sleep) |
| `Days` | One row per day: top 3 priorities and the end-of-day reflection |
| `History` | Per-day summary (formulas): adherence by minutes, deep work hours, counts, top 3 done, energy |
| `Daily schedule` | Read-only view of the Active Date (`C3`), built with formulas from the tabs above |

Statuses: **Done** (1), **Partly** (½), **Partially** (¼), **Missed** (0), **Not Counted** (left out). **Moved** (left out of adherence): the app asks for the new date and time, writes "Moved to …" in Notes, and notes the block at that time on that day (or adds the task there). Schedule Log also has **Actual Start** and **Actual End** columns (optional).
Leave Actual empty when you did what was planned.

## Setup / upgrade from v1

1. Open the sheet, then **Extensions → Apps Script**, open `PlanTracker.gs` and replace it with `apps-script/PlanTracker.gs`.
   Set `TOKEN` (keep your existing token if you already have one) and save.
2. Pick **setupPlanTracker** in the function menu and press **Run**. Allow access when asked.
   It converts `Schedule Log` to Start/End (a hidden backup copy is kept), creates `Routine` and `Days`,
   rewrites the `History` and `Daily schedule` formulas, sets the sheet time zone to India and adds a nightly job.
   It's safe to run again.
3. **Deploy → Manage deployments → Edit → Version: New version → Deploy** (first time: New deployment → Web app,
   Execute as **Me**, access **Anyone**, then paste the `/exec` URL and the token into the app's Settings).
4. Edit the `Routine` tab to match your real week.
