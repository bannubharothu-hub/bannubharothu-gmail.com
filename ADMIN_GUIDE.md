# Admin Guide — One Vision. Multiple Innovations.

## Granting Super Admin Access
There is **no default admin password**. Super Admin routes (`/api/admin/*`) are accessible only when:
1. The authenticated user's email matches an entry in the server `SUPER_ADMIN_EMAILS` comma-separated environment variable (lowercase), **or**
2. The user record has `role: 'super_admin'`.

## Capabilities
- **Overview**: Aggregated counts of workspaces, users, invoices, monthly AI usage, and open support tickets.
- **Workspace Governance**: Activate or suspend workspaces (`confirmed: true` required). Every action writes an audit entry.
- **Plan Management**: Assign subscription tiers (`free`, `starter`, `professional`, `business`, `enterprise`) and update plan pricing/limits.
- **Support Tickets**: View and reply to workspace support tickets.

## Privacy Boundary
The Super Admin dashboard exposes workspace-level metadata and aggregated counts only. It never exposes private customer lists, invoices, or payment details from tenant workspaces.
