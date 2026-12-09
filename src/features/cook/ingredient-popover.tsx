"use client";

import { useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { track } from "@/lib/analytics";
import type { ScaledIngredientLine } from "@/lib/domain/ingredient-scaling";
import {
  formatIngredientAmount,
  formatIngredientName,
  formatIngredientNote,
} from "@/lib/domain/recipe-display";
import type { StepIngredientReference } from "@/lib/domain/step-ingredient-references";

export function IngredientPopover({
  text,
  line,
  reference,
}: {
  text: string;
  line: ScaledIngredientLine;
  reference: StepIngredientReference;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const popover = useRef<HTMLDivElement>(null);
  const pointer = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  const note = formatIngredientNote(line);
  const isTotal = reference.usage !== "whole" && reference.usage !== "optional";
  const optional = reference.optional ?? reference.usage === "optional";

  useLayoutEffect(() => {
    if (!open) return;
    const button = trigger.current!;
    const panel = popover.current!;
    const anchor = button.getBoundingClientRect();
    const bounds = panel.getBoundingClientRect();
    const viewport = window.visualViewport;
    const viewportLeft = viewport?.offsetLeft ?? 0;
    const viewportTop = viewport?.offsetTop ?? 0;
    const viewportWidth = viewport?.width ?? window.innerWidth;
    const viewportHeight = viewport?.height ?? window.innerHeight;
    const center = anchor.left + anchor.width / 2;
    const left = Math.max(
      viewportLeft + 12,
      Math.min(
        center - bounds.width / 2,
        viewportLeft + viewportWidth - bounds.width - 12,
      ),
    );
    const above = anchor.top - bounds.height - 12 >= viewportTop + 12;
    const top = above
      ? anchor.top - bounds.height - 12
      : Math.min(
          anchor.bottom + 12,
          viewportTop + viewportHeight - bounds.height - 12,
        );
    panel.style.left = `${left}px`;
    panel.style.top = `${Math.max(viewportTop + 12, top)}px`;
    const arrow = pointer.current!;
    arrow.style.left = `${Math.max(16, Math.min(center - left - 10, bounds.width - 36))}px`;
    arrow.style.top = above ? "auto" : "-9px";
    arrow.style.bottom = above ? "-9px" : "auto";
    arrow.style.transform = above ? "none" : "rotate(180deg)";

    const dismiss = () => setOpen(false);
    const outside = (event: Event) => {
      if (
        event.target instanceof Node &&
        !button.contains(event.target) &&
        !panel.contains(event.target)
      )
        dismiss();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        dismiss();
        button.focus({ preventScroll: true });
      }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape);
    document.addEventListener("scroll", dismiss, true);
    window.addEventListener("resize", dismiss);
    viewport?.addEventListener("resize", dismiss);
    viewport?.addEventListener("scroll", dismiss);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape);
      document.removeEventListener("scroll", dismiss, true);
      window.removeEventListener("resize", dismiss);
      viewport?.removeEventListener("resize", dismiss);
      viewport?.removeEventListener("scroll", dismiss);
    };
  }, [open]);

  return (
    <>
      <button
        ref={trigger}
        type="button"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-describedby={open ? id : undefined}
        onClick={() => {
          if (!open) track("cook_ingredient_opened", {});
          setOpen(!open);
        }}
        className="min-h-11 cursor-pointer rounded-sm text-left text-inherit focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-leaf"
      >
        <mark className="rounded-sm bg-leaf-soft px-0.5 text-leaf underline decoration-leaf/50 decoration-2 underline-offset-4">
          {text}
        </mark>
      </button>
      {open
        ? createPortal(
            <div
              ref={popover}
              id={id}
              role="tooltip"
              className="fixed z-50 m-0 flex w-61 max-w-[calc(100vw-24px)] flex-col gap-1.5 rounded-compact bg-ink p-4 font-sans text-paper shadow-[0_6px_20px_#17171724]"
            >
              <span className="text-18 font-bold leading-6">
                {formatIngredientAmount(line)} {formatIngredientName(line)}
              </span>
              {note ? <span className="text-14 leading-5">{note}</span> : null}
              {isTotal ? (
                <span className="text-13 leading-5">Recipe total</span>
              ) : null}
              {optional ? (
                <span className="text-13 leading-5">Optional</span>
              ) : null}
              <span
                ref={pointer}
                aria-hidden="true"
                className="absolute h-2.5 w-5 bg-ink [clip-path:polygon(0_0,100%_0,50%_100%)]"
              />
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
