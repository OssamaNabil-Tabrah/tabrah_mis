import frappe

MIS_ROLE = "MIS User"


def after_install():
	"""Create the MIS User role used to grant read-only access to MIS dashboards."""
	if not frappe.db.exists("Role", MIS_ROLE):
		frappe.get_doc(
			{
				"doctype": "Role",
				"role_name": MIS_ROLE,
				"desk_access": 1,
				"description": "Read-only access to the MIS workspace and its management dashboards.",
			}
		).insert(ignore_permissions=True)
		frappe.db.commit()
