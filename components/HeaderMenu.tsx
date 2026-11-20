"use client";
import { useState } from "react";
import Link from "next/link";
import { Icon, type IconName } from "./icons";
import Sheet from "./Sheet";
import SignOutButton from "./SignOutButton";
import { ghostBtn } from "./ui";

const LINKS: { href: string; label: string; icon: IconName }[] = [
  { href: "/analytics", label: "Analytics", icon: "chart" },
  { href: "/family", label: "Family", icon: "family" },
  { href: "/settings/notifications", label: "Notifications", icon: "bell" },
];

const ROW = "flex min-h-12 items-center gap-3 rounded-full px-4 text-[15px] font-bold text-ink hover:bg-ground";

/** Phones and tablets: one menu button that holds the links, sign out, and the invite code with a copy button. */
export default function HeaderMenu({ inviteCode }: { inviteCode: string }) {
  const [isOpen, setIsOpen] = useState(false);
  const [isCopied, setIsCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(inviteCode);
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2000);
    } catch {
      setIsCopied(false);
    }
  }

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
          <div className="space-y-2 rounded-[20px] border-2 border-dashed border-[#e9c77a] bg-butter p-3">
            <p className="text-xs font-bold text-[#6b4a00]">Invite code</p>
            <div className="flex items-center justify-between gap-2">
              <span className="min-w-0 break-all font-display text-lg font-semibold text-[#6b4a00]">{inviteCode}</span>
              <button type="button" onClick={() => void copy()} className={`${ghostBtn} flex-none gap-1.5`}>
                <Icon name={isCopied ? "check" : "clip"} size={16} />{isCopied ? "Copied" : "Copy"}
              </button>
            </div>
          </div>
          <div className="px-2">
            <SignOutButton variant="link" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-muted underline disabled:opacity-60" />
          </div>
        </Sheet>
      )}
    </div>
  );
}
