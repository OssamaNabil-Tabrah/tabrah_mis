app_name = "tabrah_mis"
app_title = "Tabrah MIS"
app_publisher = "Tabrah Holding"
app_description = "Management information (MIS) dashboards for Tabrah Holding on ERPNext"
app_email = "it@tabrah-holding.com"
app_license = "mit"
app_version = "1.0.0"

required_apps = ["erpnext"]

# Tile on the /apps screen (Frappe v15+)
add_to_apps_screen = [
	{
		"name": "tabrah_mis",
		"logo": "/assets/tabrah_mis/images/tabrah-logo-reversed.svg",
		"title": "MIS",
		"route": "/app/mis",
		"has_permission": "tabrah_mis.api.financial_dashboard.has_app_permission",
	}
]

# Creates the "MIS User" role and keeps it after every migrate
after_install = "tabrah_mis.install.after_install"
after_migrate = "tabrah_mis.install.after_install"

# Drop cached dashboard data whenever the ledger changes
doc_events = {
	"GL Entry": {
		"after_insert": "tabrah_mis.api.financial_dashboard.clear_cache",
		"on_cancel": "tabrah_mis.api.financial_dashboard.clear_cache",
	},
	"Account": {
		"on_update": "tabrah_mis.api.financial_dashboard.clear_cache",
	},
}
