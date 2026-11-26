# Tabrah MIS

Management information dashboards for Tabrah Holding on ERPNext (Frappe v15+).

The first module is the **Financial Dashboard**. It sits in a new **MIS** workspace in the desk sidebar and keeps the same design as the earlier Claude dashboard. It has four views (Overview, Trends, Statements, P&L Flow), an entity switcher, quick periods with a manual From/To range, light and dark mode, a collapsible menu and full screen.

## What gets installed

| Item | Name | Purpose |
|---|---|---|
| Module | MIS | Groups everything in this app |
| Workspace | MIS (`/app/mis`) | Sidebar entry with a shortcut to the dashboard |
| Page | Financial Dashboard (`/app/financial-dashboard`) | The dashboard UI |
| API | `tabrah_mis.api.financial_dashboard.get_dashboard_data` | Direct SQL on `GL Entry` and `Account` |
| Role | MIS User | Read-only access to MIS dashboards |

Sub-views have their own URLs, so they can be bookmarked:

- `/app/financial-dashboard/overview`
- `/app/financial-dashboard/trends`
- `/app/financial-dashboard/statements`
- `/app/financial-dashboard/flow`

## Install

### Self-hosted bench

```bash
cd ~/frappe-bench
bench get-app https://github.com/<your-org>/tabrah_mis.git   # or: bench get-app /path/to/tabrah_mis
bench --site <your-site> install-app tabrah_mis
bench --site <your-site> migrate
bench build --app tabrah_mis
bench restart
```

### Frappe Cloud

1. Push this folder to a private GitHub repository named `tabrah_mis`.
2. In Frappe Cloud, open your **Bench Group**, then **Apps**, then **Add App**, and pick the repository and branch.
3. **Deploy** the bench group.
4. Open the site, go to **Apps**, then **Install App**, and choose **Tabrah MIS**.

## Who can open it

Access needs one of these roles: **System Manager**, **Accounts Manager**, **Accounts User** or **MIS User**.

The page, the workspace and the API all check this. Use **MIS User** for managers who should see the figures but not post transactions.

Company access follows ERPNext **User Permissions** on *Company*. A user restricted to certain companies only gets those companies in the dashboard. The server filters every query by them.

## How the data is read

`get_dashboard_data` runs four SQL queries scoped to the user's companies:

1. the chart of accounts;
2. daily profit and loss totals per account from 1 January of the prior year;
3. account balances at 31 December of the prior year and today;
4. the last posting date per company.

Results are cached for five minutes per company set. The cache is cleared automatically whenever a GL Entry is posted or cancelled, or an Account changes. **Refresh now** on the page bypasses the cache.

### Line classification

The rules are in `tabrah_mis/api/financial_dashboard.py` and match the earlier dashboard. Adjust `GENERIC_PARENTS`, `COST_OF_REVENUE_PREFIXES` or `bs_bucket()` if the chart of accounts changes.

**Revenue:**
- Income accounts are revenue streams.
- Income under an *Other Income* group is other income.
- Discount accounts are sales discounts.

**Costs:**
- Expense accounts whose parent group number starts with `51` or `55` are cost of revenue.
- All other expense accounts are operating expenses.
- Accounts of type *Depreciation*, and any expense with "interest" in its name, are shown separately.

**Balance sheet lines:** taken from the account type and the group path, for example *Non Current Assets*, *Loans* and *Related parties*.

## Notes

- **Periods:** calendar years (1 January to 31 December), as in the earlier dashboard. Comparisons use the same days one year earlier.
- **All entities:** adds companies together without removing intercompany items. Treat it as indicative, not consolidated.
- **Fonts:** Poppins and Tajawal are loaded from Google Fonts. If the site blocks external fonts, the page falls back to Helvetica or Arial. To self-host them, place the files in `tabrah_mis/public/fonts` and change `loadFonts()` in the page script.
- **Full screen:** uses the browser Fullscreen API on the dashboard area. If the browser refuses, the side menu is hidden instead and a message explains F11.

## Tests

```bash
bench --site <test-site> run-tests --app tabrah_mis
```

## Licence

MIT
