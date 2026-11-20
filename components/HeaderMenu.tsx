"use client";
import { useState } from "react";
import Link from "next/link";
import { Icon, type IconName } from "./icons";
import Sheet from "./Sheet";
import SignOutButton from "./SignOutButton";
import InviteCode from "./InviteCode";

const LINKS: { href: string; label: string; icon: IconName }[] = [
  { href: "/analytics", label: "Analytics", icon: "chart" },
  { href: "/family", label: "Family", icon: "family" },
  { href: "/settings/notifications", label: "Notifications", icon: "bell" },
];

const ROW = "flex min-h-12 items-center gap-3 rounded-full px-4 text-[15px] font-bold text-ink hover:bg-ground";

/** Phones and tablets: one menu button that holds the links, sign out, and the invite code with a copy button. */
export default function HeaderMenu({ inviteCode }: { inviteCode: string }) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <div className="lg:hidden">
      <button type="button" onClick={() => setIsOpen(true)} aria-label="Menu" aria-haspopup="dialog"
        className="inline-flex size-11 items-center justify-center rounded-full border-2 border-edge bg-white text-muted shadow-[0_3px_0_var(--color-lift)]">
        <Icon name="menu" size={22} />
      </button>
      {isOpen && (
        <Sheet title="Menu" onClose={() => setIsOpen(false)}>
          <ul className="space-y-1">
            {LINKS.map((l) => (
              <li key={l.href}>
                <Link href={l.href} onClick={() => setIsOpen(false)} className={ROW}><Icon name={l.icon} size={22} />{l.label}</Link>
              </li>
            ))}
          </ul>
          <div className="space-y-2 rounded-[20px] bg-white p-1">
            <p className="px-1 text-xs font-bold text-muted">Invite code</p>
            <InviteCode code={inviteCode} variant="card" />
          </div>
          {/* Last, and set apart by a divider and space, so it isn't tapped by accident while navigating. */}
          <div className="mt-2 border-t-2 border-edge pt-4">
            <SignOutButton variant="outline" />
          </div>
        </Sheet>
      )}
    </div>
  );
}
