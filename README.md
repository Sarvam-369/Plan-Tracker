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

## Money side (Expense Tracker)

Switch between **Plan** and **Money** at the top. Both use the same sheet, script and token.

| Tab | What it holds |
| --- | --- |
| `Money Log` | One row per entry: Expense, Income, Transfer, Refund or Adjustment. Amounts are in rupees |
| `Money Accounts` | Accounts with their opening balance. Money you owe (cards, loans) is negative |
| `Money Categories` | Categories and subcategories |
| `Money Budgets` | Planned amount per month and category |
| `Money Settings` | Design, month start day and limits |
| `Money Summary` | Income, expenses and savings per calendar month (formulas) |

- The tabs are created by the first Money sync, once the script is version 3.0.0 or newer.
- Transfers, card bill payments and loan principal are never counted as spending. A card purchase counts on the day you buy. A refund lowers its category.
- You can type rows into `Money Log` by hand: Date, Type, Amount and From (or To) are enough. The app fills in the ID. To remove a row, put `Yes` in Deleted rather than deleting it.
- **Paid by** in the expense form is UPI, Online, Card or Cash. UPI and Online list your bank accounts; Card lists credit cards and the debit cards of your bank accounts. Only the last 4 digits of a number are kept, in `Money Settings`.
- Categories can be added, renamed and deleted from the budget form or More → Categories. Deleting one that has entries moves them, and its budget, to a category you choose.
- Designs: **Midnight**, **Fintech** and **Glass**, in More → Money settings.
- Files: `money-core.js` (sums and sentence reading), `money.js` (screens and sync), `money.css` (the three designs).

## Tests

`node --test tests/*.test.js` checks the sums and the script against a stand-in sheet. `node tests/e2e.js` drives the app in a browser (needs Playwright).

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
