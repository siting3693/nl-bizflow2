"use client";

import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageContainer } from "@/components/ui/layout";
import { logout } from "@/lib/auth/client-actions";
import { BusinessSwitcher } from "@/features/owner/components/BusinessSwitcher";

/**
 * Owner dashboard navigation: brand, business switcher, logout. The switcher
 * shows the currently selected business (when one is open) or the general
 * state on list pages.
 */
export function OwnerNav({
  email,
  selectedBusinessId,
}: {
  email: string;
  selectedBusinessId?: string | null;
}) {
  const router = useRouter();

  async function handleLogout() {
    await logout();
    router.push("/login");
    router.refresh();
  }

  return (
    <header className="border-b border-border bg-surface">
      <PageContainer width="wide" className="flex h-16 items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          <button
            type="button"
            onClick={() => router.push("/owner/businesses")}
            className="font-heading text-lg font-bold text-navy"
          >
            NL BizFlow
          </button>
          <BusinessSwitcher selectedBusinessId={selectedBusinessId} />
        </div>
        <div className="flex items-center gap-3">
          <span className="hidden text-sm text-muted-foreground sm:block">{email}</span>
          <Button variant="outline" size="sm" onClick={handleLogout}>
            <LogOut aria-hidden="true" className="h-4 w-4" />
            Log out
          </Button>
        </div>
      </PageContainer>
    </header>
  );
}
