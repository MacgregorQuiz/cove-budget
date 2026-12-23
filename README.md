# Fiorino

Formerly Cove. The web address, `.cove` backup files, encryption labels, sync headers and the Grok connector keep the earlier name so existing plans and devices carry on working.

A Canadian-dollar spending and savings planner that runs in the browser. The hosted app uses Vercel Authentication. Save the production link as a bookmark, or install Fiorino from a supported browser. On devices without quick access, the encrypted plan locks after 15 minutes of inactivity.

## Sync your phone and computer

1. On the computer with the latest daily reports, open [Device sync](https://cove-budget.vercel.app/#sync), unlock the saved plan and choose **Start sync**. Wait for **Synced**.
2. In **Device sync → Set or change passcode**, verify your current Fiorino password and choose six digits. Your original password still opens encrypted backups and lets you reset a forgotten passcode. Keep it in a safe place.
3. On your phone open [Fiorino](https://cove-budget.vercel.app/#sync). Sign in to Vercel if asked. The app finds the synced plan automatically. Enter your six digits. You can also finish first-time passcode setup here using the original password. If the browser already has a separate plan, confirm the switch to retain it as the previous encrypted copy under **My plan**.

Passcodes require connectivity. The browser derives separate wrapping and verification material and sends the verifier proof to the protected service. The service keeps a sealed key packet and enforces a five-attempt limit across devices. Use the original password for recovery or offline access to a saved copy. Enrolling or unlocking clears the old remembered key on that browser. The hosted app checks for enrolment before allowing legacy quick access. Lock or close any sessions left open on other devices. Download an encrypted backup periodically.

Fiorino saves locally, then uploads an encrypted copy. It checks for changes on launch, on return, when the connection recovers and once a minute while the app is visible. Pending edits retry on the next open. Look for **Synced** before switching devices. Compatible edits merge automatically. If versions conflict, choose a version in **Review two versions**. The other becomes the previous encrypted plan on that device.

This installation supports one private plan. Keep Vercel Authentication on for all deployments of the main app, including API routes. The protected /api/plan proxy talks to the private storage service through the same service credential as the inbox. The cloud object stores the sealed vault and a hash for authorizing updates. It has no automatic expiry. Updates use a matching Blob ETag. Migrate the plan object if rotating COVE_INBOX_SERVICE because the storage path is derived from that secret. Do not expose either secret or storage credentials in client code.

## Getting started

Start with **Open plan file**, **Import statements** or **Start an empty plan**. On later visits, unlock your plan on the same browser. No transactions appear until you open a plan or add records. Set salary, take-home rates, starting cash, monthly category limits and goals. Choose **Save with a passphrase** to save an encrypted plan on this browser. Use **My plan → Export encrypted backup** to keep a separate copy.

- Import CAD CSV, TSV, OFX and QFX transaction files from one account at a time. Review the amounts, dates and suggested categories, especially e-transfers. Use a consistent account nickname for duplicate detection. A positive internal amount is spending. Refunds and income are negative. Do not upload statements to this repository.
- Open a category to compare merchants over 3, 6, 12, 24, 36 or 60 prior months. The average counts prior calendar months with recorded expenses, including months with zero purchases in that category. Current-month comparisons stop on the latest recorded expense or credit in the account selection. An account without charges may simply be missing records. Missing dates or accounts affect these figures. Merchant names are normalized heuristically. Select any transaction to edit its category or set a merchant rule.
- Projections start with unallocated cash at the beginning of the current month. Net pay is smoothed over 12 months. The baseline includes the recurring bonus. New raises, promotions and one-time bonuses apply in the month entered. Expense forecasts use either monthly limits or up to three recent months of history. Historical budgets use today's limits.
- Goal contributions are reserved through the deadline month. Record the saved balance manually as it changes. Plan amounts are estimates. The cash flow forecast does not calculate taxes, investment returns or debt interest. Payoff estimates appear separately in Debt and Habits. Fiorino never initiates payments.
- Fiorino does not sign in to banks. Spending analysis runs locally unless you explicitly send a selected summary for AI review. Browser storage, cloud sync and exported backups use AES-GCM with a passphrase-derived key. Unencrypted starter files and bank exports remain sensitive. Use a trusted device, lock the app when finished and keep backups. Losing a passphrase or clearing browser data can permanently lose a plan. Storage is shared by origin with other Pages projects under the same host. For additional isolation run a reviewed local copy on a separate origin.

## Daily inbox

### MoneyBOT direct delivery

The separate production receiver accepts HTTPS POSTs at `/api/purchases`. The sender keeps a random upload-only bearer token in private storage. Configure only its SHA-256 fingerprint as `COVE_BANK_SENDER_SHA256` on the receiver. Never include this credential in a query, client file, commit or chat. Test with `{"test":true}` and verify that the receiver returns HTTP 202 with `ok`, `queued` and `test` all true.

The direct sender submits the last seven days of posted CAD purchases and refunds from linked accounts nightly. Use product nicknames without numbers and null balances. Omit unavailable accounts. The service encrypts reports before storing them in a private queue with 30-day expiry. The protected app fetches the reports after device sync and needs the unlocked plan’s write credential to read them. Overlapping reports are deduplicated. Possible matches, uncertain categories and amounts over $100 are held for review. Each bank has its own last report date in Inbox. Pausing imports leaves the sender running. No access to a bank or email account is required by Fiorino.

### Optional Grok connector

Open #inbox in the browser where you saved your plan and choose **Create upload key**. **Open Grok Bot** opens a draft with your primary Bot when its message box is empty. Check the recipient before sending. If you use another Bot or the app does not open, use **Copy setup message**. Only the public server URL and setup instructions are in the draft. Give the complete Authorization header value to Grok only in a secure secret field. Keep it out of chat.

If Grok cannot configure that header for you, expand **Set up manually** and add Cove as a Remote HTTPS connector with the copied server URL and Authorization value. Send the routine instructions with Cove selected. Confirm a test receipt in Fiorino before relying on the link. Grok may still require authorization or a fresh bank sign-in.

The first report requires matching each account nickname to a Fiorino label. Choose an existing label where possible. Future reports sync on unlock, while Overview or Inbox is open and unlocked, or with **Check now**. Only new CAD postings from the connection date qualify. Balances appear separately with their dates. Exact repeat deliveries are skipped, pending items wait for a posted report and ambiguous charges go to review. An item in review affects the budget only if you choose to add it. Compare with official statements if data looks incomplete.

The separate receiver accepts a test or a structured summary over HTTPS. It sees the submitted fields during processing, encrypts each report to the plan’s public key before private storage, and returns a receipt. No Gmail access or bank passwords are needed in Fiorino. The receiver cannot recover the saved plan. Once the encrypted save succeeds on this device and any linked cloud plan, Fiorino acknowledges and removes the queued reports. Open this browser at least every two weeks to avoid missing expired deliveries. Keep an encrypted backup after pairing. **Disconnect Grok** revokes the key and removes queued reports. Also disable the routine in Grok to stop collection there.

The standalone receiver under connector runs as a separate Vercel project. Copy inbox.js from the app root into the receiver root for deployment. Use private Blob storage on the receiver and a shared production-only COVE_INBOX_SERVICE secret in both projects. The hosted app remains behind Vercel Authentication. The browser calls /api/daily on the protected production origin. Never share its deployment credentials or the service secret with a sender.

## Everyday tools

- **Search** (the magnifier, `/` or Ctrl/⌘ K) finds pages, places, categories and purchases. Type a purchase such as `coffee 4.50` to open a filled-in entry. Nothing is added until you save it.
- **Needs a look** (#review) lists uncategorized purchases, identical charges of $10 or more from the last 90 days, and charges from the last 60 days that are at least 2.5 times and $40 above your usual amount at a place with five or more earlier purchases. Suggestions come from your own rules and past categories. E-transfers never get a suggestion. Nothing changes until you choose. Smaller repeats, such as transit fares, stay under **Check records**.
- **Transactions** are grouped by day. Select a row’s icon to choose several, then change their category or delete them together. **Undo** appears for a few seconds and restores only entries that have not changed since. Search accepts `>100`, `<20`, `52.35`, `is:review`, `is:refund`, `is:income` and `merchant:"Uber Eats"`. **Save view** keeps a search with your encrypted plan.
- **Your history** with a place shows 12 months of net spending, how often you go and what you usually spend. Open it from search or from any saved transaction.
- The budget card sets aside unspent Housing and Bills limits. Its daily estimate uses the lower of the flexible amount remaining per day (including today) and the full-month flexible budget divided by calendar days. Partial records or unresolved monthly expenses pause the estimate. Check actual cash and other commitments separately in Planning.

The glass styling is in glass.css and the movement in motion.js. Both follow the device’s reduced motion and reduced transparency settings.

## Overview and deals

**Overview** shows spending over time, the remaining monthly budget and category limits. On phones, the spending chart comes first. Tap a bar for details or choose **Cash forecast** below the chart. If the selected period has no expenses, a labelled preview shows three months ending in the most recent earlier month with expenses. The selected month's amount stays blank. Use the eye button to restore hidden amounts. Use the sliders beside Import to choose the first section below the chart and hide sections you rarely use. A partial month stops at the latest recorded activity. On mobile, **Planning** is in the bottom bar and **Deals** is under **More**.

In **1M**, choose **Running total** to see spending from the start of the month through each day, or **Daily net spend** to see each day’s purchases less refunds. Both exclude income, transfers and investments. The headline and comparison stay monthly. Select a bar to see that day’s entries and both totals. Fiorino remembers the choice in this browser when local storage is available.

**Deals** (or #deals) matches an offer list to merchants, categories and card labels on this device using the previous three calendar months. Open a suggestion to review the matching records and eligibility rules. **Bills worth checking** can flag increased charges or multiple gym providers. Review the records before assuming a price increase or duplicate subscription.

**PRESTO Perks** requests a public list of featured offers from /api/perks, cached for up to an hour. No transactions, account names or search terms are sent for matching. Other listings are curated with a review date and links to check current terms. Store dates, card eligibility and enrolment requirements can vary.

Use **Check the math** to compare a qualifying purchase with your planned spend after fees and extra purchases. Bookmark curated offers to revisit them. **Log savings** records the net discount you actually received. This total is separate from your budget and transactions. Bookmarks, log entries and layout preferences are saved with your encrypted plan.

## Monthly insights

Choose **Monthly insights** below the Overview chart or open **Insights** (#insights). Use the calendar to review a month. **Review transactions** shows the recorded income and expenses behind the surplus or deficit. Refunds reduce spending. Transfers and investments are excluded. If either income or expenses are missing, the difference stays blank. This figure can change with later imports and does not measure how much you saved.

For the current month, check the last expense or refund date beside the cash figures. Income recorded after that date still counts, and later spending may be missing. The account count shows how many accounts have expense activity in the selected month. An account with no activity may be inactive or missing records.

Expand **Goal savings** to see contributions logged in that month through today. Starting balances and planned amounts stay out of the log. A contribution can already be represented by a transfer or investment, so it is shown separately. **View goals** opens current balances and targets.

**Spending by category** ranks net amounts. The bars compare positive amounts to the largest category. Select a category to inspect merchants and transactions. The signed change compares spending with the average over the selected prior window. For the current month, comparisons stop at the last recorded expense or refund. Months without expense records are skipped. As in the category view, a month with only later expenses counts as zero through the cutoff. If all prior records fall after the cutoff, the monthly review withholds the comparison. Category averages round separately and can differ from the total by a cent or two.

## Spending check-in

- The Overview budget shows three shortcuts. **Budget watch** highlights categories at 80% or more of their current limit, including rollovers. Choose one to see what changed. **Small purchases** groups purchases below $10, $20 or $50 by merchant and shows the three-month comparison before refunds. It excludes housing, bills and detected fees.
- **Test a purchase** (#purchase) shows the effect of an all-in price on this month's category and total budget. If today's cash has been confirmed in Planning, it also shows cash left after reservations until payday. A blank cash estimate requires a fresh balance. This preview changes no records.
- **What changed?** splits a category's change versus its recorded average into the effects of purchase count, purchase size and refunds. Size uses all positive purchases, weighted by count. For complete calendar periods, the end of the chart includes the full earlier months even if they were longer. Earlier account coverage can differ.

## Spending review and scenarios

**Forecast** (#forecast) uses opening cash on the first of this month. Update that amount in Income each month, excluding money set aside before the month started. Take-home pay comes from your income settings. Overview’s monthly summary uses recorded deposits when available. A positive month-end forecast can still hide a gap between paydays.

- **Try an extra expense** previews one additional purchase, monthly payment or annual bill. Enter only costs outside your selected spending estimate. An annual bill shows a monthly equivalent while the full amount comes out each year in the payment month. The preview resets on reopening the plan or changing calendar months. No transaction or payment is created.
- **Compare cash** shows month-end lows and closing balances. The 10% scenario raises ordinary spending before credits, leaving the trial amount unchanged. This month uses the greater of projected and recorded spending before gym credits, and the greater of planned and recorded investments. Current-month contributions logged in Progress count once against opening cash. Payday suggestions include only unpaid amounts.
- **How close was the spending estimate?** replays the recent-spending method for up to six finished months. Each prediction uses the preceding three calendar months with expense records, excluding transfers, investments and income. Missing months are skipped. A zero or negative average falls back to budgets in Forecast and is skipped in the historical check. The average absolute difference measures spending error only. Incomplete imports, changing expenses and missing housing can distort the comparison.

- Open **Where to look first** on Overview to inspect likely financial charges, gym costs, small purchases and repeat bills. Choose a group to see the source entries. These views can overlap. Merchant matching is approximate. Repeat candidates require consecutive months with similar totals. Small purchases are positive charges below $20 before refunds, excluding housing, bills and detected fees.
- **Income → Import updates** previews new dated changes from a Fiorino JSON plan or an update file containing only an events array. Open the site with the #updates fragment to see the file picker after unlocking a saved plan. The import skips an existing type in the same month and preserves other settings. Use the timeline to edit or delete an event. Benefits always import as estimates through this option.
- For a one-time bonus, enter a low amount and optionally a higher amount. Compare the low, midpoint, high and excluded scenarios in Forecast. The midpoint is the initial planning assumption. Your editable take-home percentage is an estimate. Recurring bonuses and fixed one-time bonuses are independent of this selector.
- Gym benefits reduce forecast expenses only when confirmed or explicitly previewed. Include dues in Health spending. The forecast caps credits at the estimated monthly gym cost, modeled Health spending, and remaining allowance. It models up to 12 months from the start month. Check actual eligibility and expiry. Update the balance when you are reimbursed. Nothing is submitted to a benefits provider.

## Debt plan, habits and building a budget

- **Spending freeze** (More > Habits or `#freeze`) tracks temporary monthly limits for up to a year. Set limits manually or use **Load freeze settings** inside **Set up freeze**, then **Save freeze**. Settings files contain private amounts in plain text. The saved freeze travels with the plan and leaves recurring budgets, goals and the Debt slider unchanged.
- During the selected months, Overview, Budgets, Budget watch and Test a purchase use freeze limits instead of regular limits and rollovers. Outside those months the regular budget applies. Debt links to the tracker. Review the inbox and check categories after importing. Posted expenses count net of refunds, excluding recognized debt interest. Purchases in zero-limit categories remain visible after refunds. Entertainment and Other share a limit.
- Month-end balance targets use the latest balances before the first month, saved APRs and payments, monthly interest and highest-rate-first repayment. The first month includes one net bonus. The comparison uses the same bonus and usual spending throughout. Record payments or update balances separately to compare actual debt to the targets.

- **Debt** (#debt) uses the cards, loans and credit lines in Net worth. It shows a debt-free date, compares paying the highest rate or the smallest balance first, and rolls each cleared payment onto the next debt. After the last one it invests the same amount at a return you choose. Mortgages are left out, and debts without a rate or payment are listed separately. Results are estimates with fixed rates and no new charges.
- **Log a payment** lowers the last recorded balance. Every $10 below a debt's lowest recorded balance earns a florin, within the shared limit of 50 a week. It doesn't move money.
- **Habits** (#habits) follows eating out (Dining), drinks (Social) and Amazon orders, each with an optional monthly cap. A gold day has none of the three. Days after your latest record are never counted.
- **Sleep on it** holds something you want for a day, two days, a week or a month before you decide.
- **Budgets → Build me a budget** averages up to three finished months, keeps needs at their usual level and trims wants by 10, 25 or 40%. Every line can be edited, and nothing changes until you choose **Use this budget**. Undo is offered straight after.

## Florence and goals

Open **Florence** (#florence or #progress) from the gold florin in the header. It is a 3D model of the Renaissance city that starts as a plaster sketch. Florins paint it in, one landmark at a time, from your workshop by the Arno to the Duomo and San Miniato on the hill. Drag to turn the city, pinch or use the buttons to zoom, select a place to fly there and read its story, or take the tour of what you have unlocked. Morning light opens at 60 florins and the starlit city at 280.

Your first goal, first positive budget and first tracked balance are worth 10 florins each. Each active goal with a target earns another 10 at 25%, 50%, 75% and 100%.

- Review the preceding Monday through Sunday once per week for 10 florins. A week without charges requires explicit confirmation. Consecutive reviews build a streak. The current week stays open until Sunday night in Toronto.
- Set a category limit for the current week for 10 florins. Edits never give extra. Recorded purchases less refunds determine the remainder. This challenge does not change recurring budgets.
- Log savings already set aside for 20 florins once per week, plus one for every $10 logged, up to 50 a week. The entry updates the saved amount and can change the remaining savings plan. It does not send money, adjust account balances or create a transaction. Use the contribution log to undo a mistake. Pin a priority goal to put it first on Overview.

Florins are worked out from the plan each time and have no cash value, so correcting a goal or undoing an entry can also take them back. Only the list of places you have already seen and your choice of light are remembered in the browser.

`florence-scene.js` draws the city with WebGL2 and generates all of its geometry and surfaces, without libraries or model files. It rests when it is off screen or left alone, lowers its resolution on slower devices, respects reduced motion and falls back to a painted picture without WebGL2. `florence*.webp` are stills rendered from the same model. Headings use EB Garamond, bundled under the SIL Open Font License (`garamond-OFL.txt`).

Florence uses the same local plan and encrypted backups as the rest of Fiorino. The overview chart compares recorded spending with observed earlier months. Choose a day to see its charges or a month to zoom in.

## Planning and reports

### Daily decisions and forecast accuracy

The **Action centre** below the current Overview chart highlights projected buffer breaches, stale cash, held imports, bill matches, overdue payments, price increases and the previous month’s saved forecast. Hidden amounts hide the feed too.

1. In **Planning → Update cash & bills**, confirm today's available balance, cash buffer, next payday and a weekly, fortnightly or four-weekly frequency. Add unpaid bills and statement payments for the coming 90 days. Select **Repeat monthly** where appropriate. A short month uses its final day and the original day returns when possible. Advance or remove paid bills to avoid carrying overdue payments forward.
2. **Set cash assumptions** uses a fixed net deposit and everyday spending per day, separate from the monthly salary, bonus and trial scenarios. Exclude money already reserved from opening cash. Enter this month’s outstanding savings as one-time commitments. On subsequent month starts Fiorino reserves goals, investments and annual contributions automatically. Avoid duplicating these or including the same costs in card payments and daily spending.
3. **View daily balances** shows cash after costs and before deposits, then each day’s closing balance. **When can I afford this?** checks the earliest purchase after cleared deposits that leaves the buffer intact through day 90. Existing gaps, missing balance confirmation or manual pay frequency prevent a date estimate. It cannot account for missing bills or costs beyond the horizon.
4. **Match bills** suggests recorded expenses by name within seven days of a bill or during the annual fund’s due month. Check the amount and account. Confirming a fully paid bill requires refreshed cash and removes it or advances its monthly date. Annual payments link to the reserve. To correct a bill match, clear it in Transactions and restore the commitment in Planning. Matching never moves money.
5. **Forecast → Forecast accuracy** saves one baseline for this month or next and keeps the latest 36 months. Save ahead of the month for a full forward comparison. After month-end, check income, spending outside linked annual costs, and the largest category differences against the original limits or averages. Imports can change actuals. Incomplete months may distort the average absolute spending error. Months without expense records are skipped.

Future Overview monthly estimates follow the selected Forecast scenario including trial costs. An annual fund with a linked payment this month keeps its schedule until next month unless the payment is unlinked. If historical split charges have different saved ceilings, the largest ceiling applies once for the cycle.

### Spending guardrails

Open **Planning → Add guardrail** (#guardrails). Choose one or more categories, a shared monthly limit and the percentage that triggers an early warning. Optionally choose a category to pause when you hit the limit. For example, select Dining and Social, enter $400, choose 80% and select Shopping. You’ll see a warning at $320 and a reminder to pause Shopping at $400.

Use **Test a purchase** before buying. The preview and the transaction editor show the effect of an amount on the rule. Overview uses posted or manually entered expenses through today, less refunds, and resets each calendar month in Toronto. A delayed import can delay the alert. Rules leave your budgets unchanged and cannot block a card. Select a rule to edit or remove it.

### Annual sinking funds

Open **Planning → Add fund** (#funds) or review a suggested annual renewal from Subscription watch. Enter the bill amount, due month and balance already set aside at the beginning of this month. A $1,200 bill with $300 already saved and six months remaining needs $150 a month through the due month. After that, Fiorino plans $100 a month for the next annual cycle. Choose an earlier month if you need the money before the due month’s contribution.

- Forecast and the Overview cash estimate reserve the monthly contribution automatically. The balances assume each planned contribution happened and each bill was paid when due. Edit the opening balance to correct a missed deposit. Exclude earlier reserves from opening cash. Leave the annual cost out of ordinary monthly limits, goals and trial expenses. No money moves.
- When the payment posts, select it in Transactions and choose its **Annual bill** fund. The full purchase stays in spending reports and guardrails. The cash estimate counts only the excess above the annual amount as ordinary spending. For prior cycles, linking the bill removes the covered amount from recent spending estimates. When setting up a suggested fund, you can exclude the last payment from those averages directly.
- Payday treats planned reserves as optional suggestions. Only add money still to be set aside before that payday. Removing a fund clears its links and makes the purchases count normally in forecasts again.

**Subscription watch** estimates the next charge within 90 days using the most recent billing date and price. If the next month lacks that day, it uses the last day of that month. A missed date stops the estimate. Possible overlaps include the same merchant across accounts and related storage, music, video or AI subscriptions. Open each match to review the underlying charges. Verify renewal dates and terms with the provider. Annual costs are estimates, and these suggestions never add bills to cash projections or cancel services.

- **Planning** (#planning) calculates an amount per day from cash you confirm today. Include outstanding commitments through payday, including overdue amounts, and choose a buffer. Refresh the balance after spending. The number expires the next day. Subscription watch (#subscriptions) checks recorded monthly and annual charges. Mark reviewed increases or add other merchants to watch. Review the invoice to confirm any change.
- **Wealth** (#wealth) uses manually recorded asset and debt balances. History uses the last recorded balance for each account on each date. Monthly payment scenarios assume a constant rate and no new charges. They do not initiate payments or modify the cash forecast.
- **Budgets** (#rollovers) can carry unused amounts or overspending into the following month. Budgets default to no rollover. The current base limit is used for recalculation. Gaps in purchase history reset carry. The base forecast stays independent.
- **Weekly** (#weekly) analyzes the latest finished Monday–Sunday week when the app is open. It compares up to four earlier weeks with spending, skipping missing weeks. Select a bar or category to see the records. Import the optional calendar download to create a private weekly reminder. No reports are emailed or generated on a remote server.
- **Insights** (#lifestyle) compares equal periods around a raise. Enter typical monthly take-home pay for each period to estimate how much of the change is left after spending. The percentage can be negative or above 100%.

## Financial coach and optional cloud review

- **Insights** (#coach) includes Ask Fiorino. It classifies short spending questions locally using nearest matching examples weighted by TF-IDF. The answers use calculations on your recorded data. It does not run general-purpose chat or save questions. Check the period and category shown in the answer.
- Try a savings target, see changes by merchant, or predict the next seven days of flexible spending. The local nearest-neighbour model uses up to two years of history. It requires recorded purchases in the last four weeks and eight earlier training examples. Each example contains four weeks of activity and the outcome in the fifth. Accuracy is checked on up to eight later weeks using only earlier examples. Missing accounts can make the results misleading.
- When the browser already has a compatible local language model, **Write a review on this device** generates a short review using rounded flexible category totals only. If your browser offers a model download, **Set up browser AI** lets you opt in. The browser may download several gigabytes. Fiorino never starts this automatically. All of the other local tools work independently.

- Select a category in Budgets or Overview. The range selects the prior months and the rightmost bar is the selected month. A dash means there are no expense records on that account selection. An observed month with no purchases in a category is zero for net spending. A missing average purchase size is left blank. Gross purchases and refunds are separate from net spending.
- Use **Insights** for a spending heatmap, recorded income vs. expenses and adjustable savings experiments. Full historical calendar months are shown on the heatmap. The category screen compares the same days when the current month is selected unless you switch to full prior months. A calendar month with records may still be incomplete.
- **Cloud AI or ChatGPT** checks server configuration without sending plan data. This cannot confirm available credits. Only after you press **Send selected totals** does the server receive the chosen standard categories, rounded dollar totals, average, budget, purchase counts, number of prior months and partial-month flag. Exclude any sensitive category. The endpoint rejects statement data, account names, merchants, pay, goals, transaction dates and free text. The API requests no stored response. Service providers may still retain logs and charge usage fees. The alternative copy button writes a prompt to the clipboard for manual use.
- Keep Vercel Authentication enabled for **all** environments including production before enabling the coach. API origin checks and instance-level throttling do not authenticate visitors. The static client remains usable on its own. The included Node function checks server-side OPENAI_API_KEY first, then AI_GATEWAY_API_KEY, then the built-in production Vercel identity. Keys are optional and must never appear in the browser, public repository, or plan. If needed, add a sensitive environment variable for production in Vercel, then redeploy. The default model is GPT-5.4 mini. Gateway access depends on credits and model availability. A direct OpenAI connection accepts an optional OPENAI_MODEL. No automatic fallback after a provider error.

## Development

Serve the repository root with `python -m http.server 8000 --bind 127.0.0.1`. Use a recent Node.js version to run `node --test tests/*.test.cjs`. The app uses no build system or third-party runtime libraries.

## Check records

Open **Transactions → Check records** or use #reconcile. Inspect the first and last transaction dates per account, separate purchases from credits and review identical entries. Excluding one duplicate is reversible. Equal purchases can be legitimate. Imports compare available statement references, account nicknames, purchase and posting dates, labels, amounts and occurrence counts. Review unchecked rows before importing. Use one nickname per account.

**Compare file** previews category and source-label changes from a checked Fiorino JSON file. It skips unmatched records, conflicting groups, manually confirmed categories and groups with unequal counts. It never inserts new charges. Keep unencrypted plan files private. Use encrypted backups to move a saved plan.

The overview shows the monthly limits including active rollovers, recorded net spending and the remaining budget. This is an estimate based on available entries. It does not track a live balance or reserve funds for outstanding bills.

## Keeping a plan

Open a plan and choose **Keep on this device**. Enter the current Fiorino password to encrypt the selected plan, or set a new password. The next launch in this browser profile asks only for the password. The #keep shortcut starts a one-time import and is cleared on opening. Existing installations retain their encrypted plan, with an additional previous-plan slot available from **My plan**. The previous copy is separate, so replacing the active plan will not merge edits between copies. The app saves changes after encryption, checks for concurrent edits and requests persistent browser storage when available. Clearing browser data or losing this device can still remove local copies. Keep an encrypted export separately.

## Card rewards

Choose **More → Rewards** or open #rewards. The account breakdown shows purchases and credits for the last 3, 6 or 12 calendar months. Check inferred product tiers and point values in **Cards & rates**. The app does not have network merchant codes, acceptance or pre-authorized payment flags. It estimates rewards only for repeated purchases, ranks card choices using dollars and tracks point changes by loyalty program. The optional recurring offer is a hypothetical cash back rate with a configurable annual spending cap. No payment details change.

The baseline uses the latest card per merchant. Estimates model a constant monthly budget over a fresh year with category caps. Stable single monthly bills use the median of up to three charges. Other purchases use net spend divided by the selected window. Transactions in the current month can update the last card and bill amount. One-off, ambiguous and stale items sit outside the projection. Annual fees, interest, promotions and unused card benefits are excluded. Merchant overrides change only rewards settings. See **How it works** for issuer terms and limitations.
