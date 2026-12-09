"use client";

import { Info, X } from "lucide-react";
import { useId, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils/cn";

export function InfoBox({
  title,
  children,
  dismissible = false,
  className,
  onDismiss,
}: {
  title: string;
  children: ReactNode;
  dismissible?: boolean;
  className?: string;
  onDismiss?: () => void;
}) {
  const titleId = useId();
  const [dismissed, setDismissed] = useState(false);
  if (dismissed) return null;

  return (
    <aside
      aria-labelledby={titleId}
      className={cn(
        "relative flex items-start gap-2.5 rounded-md border border-info-border bg-info-soft py-3 pr-3 pl-3",
        className,
      )}
    >
      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-info-border text-info-ink">
        <Info aria-hidden="true" className="size-4" strokeWidth={1.8} />
      </span>
      <div className="min-w-0 flex-1">
        <h2
          id={titleId}
          className={cn(
            "py-1 text-14 leading-5 font-semibold text-info-ink",
            dismissible && "pr-10",
          )}
        >
          {title}
        </h2>
        {children}
      </div>
      {dismissible ? (
        <Button
          variant="ghost"
          size="headerIcon"
          className="absolute top-1 right-1 text-info-ink hover:bg-info-border"
          aria-label={`Dismiss ${title}`}
          onClick={() => {
            setDismissed(true);
            onDismiss?.();
          }}
        >
          <X aria-hidden="true" className="size-4" />
        </Button>
      ) : null}
    </aside>
  );
}
