# Cove

A Canadian-dollar spending and savings planner that runs in the browser. The hosted app uses Vercel Authentication. Save the production link as a bookmark, or install Cove from a supported browser. The encrypted plan locks after 15 minutes of inactivity.

## Getting started

The first visit opens a fictional, temporary demo. Select **Demo plan → Start an empty plan** or **Open plan file**. Set salary, take-home rates, starting cash, monthly category limits and goals. Choose **Save with a passphrase** to save an encrypted plan on this browser. Use **My plan → Export encrypted backup** to keep a separate copy.

- Import CAD CSV, TSV, OFX and QFX transaction files from one account at a time. Review the amounts, dates and suggested categories, especially e-transfers. Use a consistent account nickname for duplicate detection. A positive internal amount is spending. Refunds and income are negative. Do not upload statements to this repository.
- Open a category to compare merchants over 3, 6 or 12 months. The average counts prior calendar months with recorded expenses, including months with zero purchases in that category. For the current month the comparison stops at the same day of each month. Missing dates or accounts affect these figures. Merchant names are normalized heuristically. Select any transaction to edit its category or set a merchant rule.
- Projections start with unallocated cash at the beginning of the current month. Net pay is smoothed over 12 months. The baseline includes the recurring bonus. New raises, promotions and one-time bonuses apply in the month entered. Expense forecasts use either monthly limits or up to three recent months of history. Historical budgets use today's limits.
- Goal contributions are reserved through the deadline month. Record the saved balance manually as it changes. Plan amounts are estimates. This app does not calculate taxes, returns, interest on debt, or initiate payments.
- No live bank connection, telemetry, analytics, or server-side data store. Browser storage and exported backups use AES-GCM with a passphrase-derived key. Unencrypted starter files and bank exports remain sensitive. Use a trusted device, lock the app when finished and keep backups. Losing a passphrase or clearing browser data can permanently lose a plan. Storage is shared by origin with other Pages projects under the same host. For additional isolation run a reviewed local copy on a separate origin.

## Spending review and scenarios

- Open **Where to look first** on Overview to inspect likely financial charges, gym costs, small purchases and repeat bills. Choose a group to see the source entries. These views can overlap. Merchant matching is approximate. Repeat candidates require consecutive months with similar totals. Small purchases are positive charges below $20 before refunds, excluding housing, bills and detected fees.
- **Income → Import updates** previews new dated changes from a Cove JSON plan or an update file containing only an events array. Open the site with the #updates fragment to see the file picker after unlocking a saved plan. The import skips an existing type in the same month and preserves other settings. Use the timeline to edit or delete an event. Benefits always import as estimates through this option.
- For a one-time bonus, enter a low amount and optionally a higher amount. Compare the low, midpoint, high and excluded scenarios in Forecast. The midpoint is the initial planning assumption. Your editable take-home percentage is an estimate. Recurring bonuses and fixed one-time bonuses are independent of this selector.
- Gym benefits reduce forecast expenses only when confirmed or explicitly previewed. Include dues in Health spending. The forecast caps credits at the estimated monthly gym cost, modeled Health spending, and remaining allowance. It models up to 12 months from the start month. Check actual eligibility and expiry. Update the balance when you are reimbursed. Nothing is submitted to a benefits provider.

## Development

Serve the repository root with `python -m http.server 8000 --bind 127.0.0.1`. Use a recent Node.js version to run `node --test tests/*.test.cjs`. The app uses no build system or third-party runtime libraries.
