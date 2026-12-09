import { formatPercent } from "@/lib/format";
import { cn } from "@/lib/utils";

interface ReturnBadgeProps {
  value: number | null | undefined;
  size?: "sm" | "md" | "lg";
  showArrow?: boolean;
  className?: string;
}

export function ReturnBadge({
  value,
  size = "md",
  showArrow = true,
  className,
}: ReturnBadgeProps) {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return (
      <span className={cn("ltr-num text-muted-foreground", className)}>—</span>
    );
  }

  const isPositive = value > 0.00005;
  const isNegative = value < -0.00005;

  return (
    <span
      className={cn(
        "ltr-num inline-flex items-center gap-0.5 font-semibold",
        isPositive && "text-gain",
        isNegative && "text-loss",
        !isPositive && !isNegative && "text-muted-foreground",
        size === "sm" && "text-xs",
        size === "md" && "text-sm",
        size === "lg" && "text-xl",
        className,
      )}
    >
      {showArrow && (isPositive ? <span aria-hidden="true">▲</span> : isNegative ? <span aria-hidden="true">▼</span> : null)}
      <span>{formatPercent(value)}</span>
    </span>
  );
}
