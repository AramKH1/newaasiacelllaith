import { ReactNode } from "react";
import { UserProfile } from "@/types/auth";
import { SidebarNav } from "@/components/layout/sidebar-nav";
import { Topbar } from "@/components/layout/topbar";
import { AnnouncementsTicker } from "@/components/layout/announcements-ticker";

type Props = {
  profile: UserProfile;
  children: ReactNode;
};

export function AppShell({ profile, children }: Props) {
  return (
    <div className="appShell">
      <SidebarNav role={profile.role} />
      <div className="contentArea">
        <AnnouncementsTicker profile={profile} />
        <Topbar profile={profile} />
        <section>{children}</section>
      </div>
    </div>
  );
}
