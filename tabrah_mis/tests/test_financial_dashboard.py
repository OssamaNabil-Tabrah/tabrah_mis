import frappe
from frappe.tests.utils import FrappeTestCase

from tabrah_mis.api.financial_dashboard import (
	bs_bucket,
	build_bs,
	build_pl,
	classify_pl,
	get_dashboard_data,
)


class TestFinancialDashboard(FrappeTestCase):
	def test_classification(self):
		self.assertEqual(
			classify_pl({"account_name": "Dine In Sales", "parent_account": "40100 - INCOME FROM SALES - NH", "root_type": "Income"})[0],
			"rev",
		)
		self.assertEqual(
			classify_pl({"account_name": "Food Cost", "parent_account": "51100 - Food Cost - NH", "root_type": "Expense"})[0],
			"cogs",
		)
		self.assertEqual(
			classify_pl({"account_name": "Depreciation", "account_type": "Depreciation", "parent_account": "52000 - GEN AND ADMIN - NH", "root_type": "Expense"})[0],
			"da",
		)
		self.assertEqual(bs_bucket({"account_name": "Cash", "account_type": "Cash", "root_type": "Asset"}, ""), "cash")

	def test_build_shapes(self):
		leaf = {"S": frappe._dict(account_name="Sales", parent_account="40100 - Income From Sales - XX", root_type="Income")}
		pl = build_pl([{"company": "C", "account": "S", "posting_date": "2026-01-05", "amount": -100}], leaf)
		self.assertEqual(pl["C"][0][2]["26-01"]["5"], 100)
		bs = build_bs([{"company": "C", "account": "S", "b0": -10, "b1": -20}], leaf, {})
		self.assertEqual(bs["C"]["pl"], [-10, -20])

	def test_endpoint_runs_for_administrator(self):
		frappe.set_user("Administrator")
		data = get_dashboard_data(refresh=1)
		for key in ("asof", "cy", "py", "pl", "bs", "companies"):
			self.assertIn(key, data)
