"use client";

import { useRef, type ComponentPropsWithoutRef, type RefObject } from "react";
import { Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils/cn";

type SearchInputProps = Omit<
  ComponentPropsWithoutRef<"input">,
  "value" | "onChange" | "className" | "children"
> & {
  value: string;
  onValueChange: (value: string) => void;
  clearLabel: string;
  variant?: "filled" | "outline";
  className?: string;
  inputRef?: RefObject<HTMLInputElement | null>;
};

/** Shared search control; callers own labels, matching and result state. */
export function SearchInput({
  value,
  onValueChange,
  clearLabel,
  variant = "filled",
  className,
  inputRef,
  disabled,
  ...inputProps
}: SearchInputProps) {
  const localRef = useRef<HTMLInputElement>(null);
  const ref = inputRef ?? localRef;
  return (
    <div
      className={cn(
        "flex w-full shrink-0 items-center gap-2.5 rounded-compact px-3.5 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-cadmium",
        variant === "filled"
          ? "h-12 bg-mist"
          : "min-h-13.5 border border-border",
        className,
      )}
    >
      <Search
        aria-hidden="true"
        className="size-5 shrink-0 text-graphite"
        strokeWidth={1.8}
      />
      <input
        type="text"
        inputMode="search"
        enterKeyHint="search"
        autoComplete="off"
        {...inputProps}
        ref={ref}
        disabled={disabled}
        value={value}
        onChange={(event) => onValueChange(event.target.value)}
        className={cn(
          "min-w-0 flex-1 bg-transparent text-16 text-ink outline-none placeholder:text-graphite",
          variant === "outline" && "py-3",
        )}
      />
      {value ? (
        <Button
          type="button"
          variant="ghost"
          size="headerIcon"
          className="-mr-2"
          aria-label={clearLabel}
          disabled={disabled}
          onClick={() => {
            onValueChange("");
            ref.current?.focus();
          }}
        >
          <X aria-hidden="true" className="size-4" />
        </Button>
      ) : null}
    </div>
  );
}
