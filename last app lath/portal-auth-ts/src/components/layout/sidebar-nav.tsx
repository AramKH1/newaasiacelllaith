import Link from "next/link";
import { AppRole } from "@/types/auth";
import { canAccessAdmin, canAccessEditor, canAccessShopManager } from "@/lib/auth/role-helpers";

type Props = {
  role: AppRole;
};

export function SidebarNav({ role }: Props) {
  return (
    <aside className="sidebar">
      <div className="brand">Laith Portal</div>
      <nav className="navList">
        <Link href="/dashboard">Dashboard</Link>
        <Link href="/knowledge">Knowledge Home</Link>
        <Link href="/search">Search</Link>
        <Link href="/apps">Systems / Apps</Link>
        <Link href="/decision-trees">Decision Trees</Link>
        <Link href="/bookmarks">Bookmarks</Link>
        <Link href="/analytics">Analytics</Link>
        {canAccessAdmin(role) ? <Link href="/analytics/search">Search Analytics</Link> : null}
        <Link href="/announcements">Announcements</Link>
        {canAccessAdmin(role) ? <Link href="/users">Users</Link> : null}
        {canAccessAdmin(role) ? <Link href="/admin/audit">Audit Logs</Link> : null}
        {canAccessEditor(role) ? <Link href="/editor">Editor Workspace</Link> : null}
        {canAccessEditor(role) ? <Link href="/editor/review-queue">Review Queue</Link> : null}
        {canAccessAdmin(role) ? <Link href="/admin">Admin Dashboard</Link> : null}
        {canAccessShopManager(role) ? <Link href="/shop-manager">Shop Manager Panel</Link> : null}
        <Link href="/settings">Settings</Link>
      </nav>
    </aside>
  );
}
