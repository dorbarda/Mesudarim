import { cn } from "@/lib/utils";

/**
 * Simple 5-ascending-bars logo (docs/DESIGN.md §5.9).
 */
export function Logo({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 28 24"
      fill="none"
      aria-hidden="true"
      className={cn("size-6 text-primary", className)}
    >
      <rect x="2" y="16" width="3.5" height="6" rx="1" fill="currentColor" opacity="0.35" />
      <rect x="7.2" y="13" width="3.5" height="9" rx="1" fill="currentColor" opacity="0.5" />
      <rect x="12.4" y="9.5" width="3.5" height="12.5" rx="1" fill="currentColor" opacity="0.68" />
      <rect x="17.6" y="6" width="3.5" height="16" rx="1" fill="currentColor" opacity="0.85" />
      <rect x="22.8" y="2" width="3.5" height="20" rx="1" fill="currentColor" />
    </svg>
  );
}
