"""Financial dashboard API for the MIS workspace.

Reads the general ledger with direct SQL (fast, one round trip per dataset) and
enforces access itself:

* the user must hold one of ALLOWED_ROLES, and
* only companies the user may see (User Permissions on Company) are queried.

Returns the same payload the dashboard page expects:

    {
      "v": 2, "asof": "YYYY-MM-DD", "cy": 2026, "py": 2025,
      "companies": [{"name", "label", "abbr"}],
      "last_post": {company: "YYYY-MM-DD"},
      "pl": {company: [[section, label, {"YY-MM": {"day": amount}}], ...]},
      "bs": {company: {bucket: [balance_prior_year_end, balance_today]}},
    }

P&L amounts are positive for revenue and for costs (sign handled per section).
Balance-sheet buckets keep the ledger sign (debit positive).
"""

import hashlib
import re

import frappe
from frappe import _
from frappe.utils import cint, getdate, now, today

ALLOWED_ROLES = ("System Manager", "Accounts Manager", "Accounts User", "MIS User")
CACHE_PREFIX = "tabrah_mis:fin_dashboard:"
CACHE_TTL = 300  # seconds

# Parent groups whose children are reported by their own account name.
GENERIC_PARENTS = (
	"direct expense",
	"stock expense",
	"gen and admin",
	"general and administrative",
	"other expenses",
	"income",
	"income from sales",
	"income from gym packages",
	"income from service",
	"marketing income",
)
COST_OF_REVENUE_PREFIXES = ("51", "55")  # account-number prefixes of the parent group


# --------------------------------------------------------------------------- access


def _cache():
	return frappe.cache() if callable(frappe.cache) else frappe.cache


def has_app_permission():
	return bool(set(frappe.get_roles()) & set(ALLOWED_ROLES))


def _check_access():
	if not has_app_permission():
		frappe.throw(
			_("You need the MIS User or Accounts role to open the financial dashboard."),
			frappe.PermissionError,
		)


def _allowed_companies():
	companies = frappe.get_all("Company", fields=["name", "company_name", "abbr"], order_by="name")
	if frappe.session.user == "Administrator":
		return companies
	restricted = frappe.permissions.get_user_permissions(frappe.session.user).get("Company") or []
	allowed = {d.get("doc") for d in restricted}
	return [c for c in companies if not allowed or c.name in allowed]


def clear_cache(doc=None, method=None):
	"""Invalidate cached dashboard data (hooked to GL Entry and Account changes)."""
	try:
		_cache().delete_keys(CACHE_PREFIX)
	except Exception:
		pass


# --------------------------------------------------------------------------- endpoint


@frappe.whitelist()
def get_dashboard_data(refresh=0):
	_check_access()
	companies = _allowed_companies()
	if not companies:
		frappe.throw(_("You do not have access to any company."), frappe.PermissionError)

	names = [c.name for c in companies]
	td = getdate(today())
	key = CACHE_PREFIX + hashlib.md5(("|".join(sorted(names)) + "|" + str(td)).encode()).hexdigest()

	if not cint(refresh):
		cached = _cache().get_value(key)
		if cached:
			return cached

	data = build_payload(names, td)
	data["companies"] = [{"name": c.name, "label": c.company_name or c.name, "abbr": c.abbr} for c in companies]
	data["generated_at"] = now()
	_cache().set_value(key, data, expires_in_sec=CACHE_TTL)
	return data


# --------------------------------------------------------------------------- queries


def build_payload(companies, td):
	cy = td.year
	py = cy - 1
	params = {"companies": tuple(companies)}

	accounts = frappe.db.sql(
		"""
		select name, account_name, account_number, parent_account, account_type, root_type, is_group
		from `tabAccount`
		where company in %(companies)s
		""",
		params,
		as_dict=True,
	)
	leaf = {a.name: a for a in accounts if not a.is_group}
	parents = {a.name: a.parent_account for a in accounts if a.is_group}

	pl_rows = frappe.db.sql(
		"""
		select gle.company, gle.account, gle.posting_date,
			sum(gle.debit) - sum(gle.credit) as amount
		from `tabGL Entry` gle
		inner join `tabAccount` acc on acc.name = gle.account
		where gle.is_cancelled = 0
			and gle.company in %(companies)s
			and acc.root_type in ('Income', 'Expense')
			and gle.posting_date between %(start)s and %(end)s
		group by gle.company, gle.account, gle.posting_date
		""",
		{**params, "start": f"{py}-01-01", "end": f"{cy}-12-31"},
		as_dict=True,
	)

	bs_rows = frappe.db.sql(
		"""
		select gle.company, gle.account,
			sum(case when gle.posting_date <= %(d0)s then gle.debit - gle.credit else 0 end) as b0,
			sum(case when gle.posting_date <= %(d1)s then gle.debit - gle.credit else 0 end) as b1
		from `tabGL Entry` gle
		where gle.is_cancelled = 0
			and gle.company in %(companies)s
		group by gle.company, gle.account
		""",
		{**params, "d0": f"{py}-12-31", "d1": str(td)},
		as_dict=True,
	)

	last_post = frappe.db.sql(
		"""
		select company, max(posting_date) as last_date
		from `tabGL Entry`
		where is_cancelled = 0 and company in %(companies)s
		group by company
		""",
		params,
		as_dict=True,
	)

	return {
		"v": 2,
		"asof": str(td),
		"cy": cy,
		"py": py,
		"last_post": {r.company: str(r.last_date) for r in last_post},
		"pl": build_pl(pl_rows, leaf),
		"bs": build_bs(bs_rows, leaf, parents),
	}


# --------------------------------------------------------------------------- classification (pure)


def clean_name(s):
	s = (s or "").strip()
	s = re.sub(r"^\d+\s*-\s*", "", s)  # leading account number
	s = re.sub(r"\s*-\s*[A-Z]{2,5}$", "", s)  # trailing company abbreviation
	s = re.sub(r"\s+", " ", s)
	if s.isupper() and len(s) > 4:
		s = s.title()
	return s


def parent_number(parent):
	m = re.match(r"^(\d+)", (parent or "").strip())
	return m.group(1) if m else ""


def is_generic(parent_label):
	low = parent_label.lower()
	return any(k in low for k in GENERIC_PARENTS)


def classify_pl(acc):
	"""Return (section, label, sign) for an Income/Expense leaf account."""
	name = acc.get("account_name") or ""
	number = acc.get("account_number") or ""
	if not re.search(r"[A-Za-z]", name) and number:  # name and number swapped in the chart
		name = number
	parent = clean_name(acc.get("parent_account"))
	pnum = parent_number(acc.get("parent_account"))
	low, lp = name.lower(), parent.lower()

	if acc.get("root_type") == "Income":
		if "other income" in lp:
			return "oi", clean_name(name), -1
		if "discount" in low or "discount" in lp:
			return "disc", "Sales discounts", 1
		return "rev", clean_name(name), -1

	if (acc.get("account_type") or "") == "Depreciation":
		return "da", "Depreciation & amortisation", 1
	if "interest" in low:
		return "int", "Interest expense", 1
	label = clean_name(name) if is_generic(parent) else parent
	if pnum[:2] in COST_OF_REVENUE_PREFIXES:
		return "cogs", label, 1
	return "opex", label, 1


def build_pl(rows, leaf):
	out, cls = {}, {}
	for r in rows:
		acc = leaf.get(r["account"])
		if not acc:
			continue
		if r["account"] not in cls:
			cls[r["account"]] = classify_pl(acc)
		sec, label, sign = cls[r["account"]]
		d = getdate(r["posting_date"])
		ym = f"{str(d.year)[2:]}-{d.month:02d}"
		bucket = out.setdefault(r["company"], {}).setdefault(f"{sec}|{label}", {}).setdefault(ym, {})
		bucket[str(d.day)] = bucket.get(str(d.day), 0) + sign * float(r["amount"] or 0)

	result = {}
	for company, lines in out.items():
		result[company] = [
			[
				key.split("|", 1)[0],
				key.split("|", 1)[1],
				{ym: {day: round(v) for day, v in days.items() if round(v)} for ym, days in months.items()},
			]
			for key, months in lines.items()
		]
	return result


def ancestry(parent, parents):
	path, n = [], 0
	while parent and n < 25:
		path.append(parent.lower())
		parent = parents.get(parent)
		n += 1
	return " / ".join(path)


def bs_bucket(acc, path):
	"""Map a leaf account to a balance-sheet line."""
	name = (acc.get("account_name") or "").lower()
	t = acc.get("account_type") or ""
	root = acc.get("root_type")
	if root in ("Income", "Expense"):
		return "pl"
	if root == "Asset":
		non_current = (
			"non current" in path
			or "none current" in path
			or "fixed asset" in path
			or ("deposit" in path and "current asset" not in path)
		)
		if t in ("Cash", "Bank"):
			return "cash"
		if t == "Stock":
			return "inv"
		if t in ("Fixed Asset", "Capital Work in Progress"):
			return "ppe"
		if t == "Accumulated Depreciation":
			return "accdep"
		if any(k in name or k in path for k in ("related",)) or any(
			k in name for k in ("partner", "velo", "neighborhood", "mill")
		):
			return "rp_rec"
		if non_current:
			return "onca"
		if t == "Receivable":
			return "ar"
		return "oca"
	if root == "Liability":
		if "related" in name:
			return "rp_pay"
		if t == "Bank":
			return "cc"
		if "loan" in path or "borrow" in path or "loan" in name:
			return "loans"
		if "end of serv" in name:
			return "eosb"
		if t == "Payable":
			return "ap"
		return "ocl"
	if "retained" in name:
		return "re"
	if "current" in name or "current" in path:
		return "pca"
	return "cap"


def build_bs(rows, leaf, parents):
	out = {}
	for r in rows:
		acc = leaf.get(r["account"])
		b0, b1 = float(r["b0"] or 0), float(r["b1"] or 0)
		if not acc or not (round(b0) or round(b1)):
			continue
		key = bs_bucket(acc, ancestry(acc.get("parent_account"), parents))
		v = out.setdefault(r["company"], {}).setdefault(key, [0.0, 0.0])
		v[0] += b0
		v[1] += b1
	return {co: {k: [round(v[0]), round(v[1])] for k, v in d.items()} for co, d in out.items()}
