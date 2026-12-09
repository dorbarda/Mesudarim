"use client";

import { Info } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

interface MetricInfoDialogProps {
  title: string;
  formula: string;
  explanation: string;
}

export function MetricInfoDialog({
  title,
  formula,
  explanation,
}: MetricInfoDialogProps) {
  return (
    <Dialog>
      <DialogTrigger
        className="inline-flex size-5 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label={`איך מחשבים ${title}`}
      >
        <Info className="size-3.5" />
      </DialogTrigger>
      <DialogContent className="sm:max-w-md" dir="rtl">
        <DialogHeader className="text-start">
          <DialogTitle>איך מחשבים {title}?</DialogTitle>
          <DialogDescription className="pt-2 text-foreground/85 leading-relaxed">
            {explanation}
          </DialogDescription>
        </DialogHeader>
        <div className="rounded-lg border bg-muted/50 px-3 py-2.5 text-xs text-muted-foreground">
          <div className="mb-1 font-medium text-foreground">נוסחה:</div>
          <div className="ltr-num text-start font-mono text-xs">{formula}</div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
