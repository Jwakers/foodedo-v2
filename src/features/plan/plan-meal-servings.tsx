"use client";

import { ChevronDown, Minus, Plus } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { track } from "@/lib/analytics";
import { Button } from "@/components/ui/button";
import {
  MAXIMUM_PLAN_SERVINGS,
  MINIMUM_PLAN_SERVINGS,
} from "@/lib/domain/guest-draft";

export const MEAL_SERVINGS_DEBOUNCE_MS = 300;

export type MealServingsControlProps = {
  defaultServings?: number;
  servingsOpen?: boolean;
  onServingsOpenChange?: (open: boolean) => void;
  onSetMealServings?: (
    date: string,
    servingsOverride: number | null,
  ) => Promise<void>;
  servingsDisabled?: boolean;
};

export function PlanMealServings({
  date,
  title,
  requestedServings,
  servingsOverride,
  quantityNotice,
  defaultServings,
  servingsOpen = false,
  onServingsOpenChange,
  onSetMealServings,
  servingsDisabled = false,
}: MealServingsControlProps & {
  date: string;
  title: string;
  requestedServings: number;
  servingsOverride?: number;
  quantityNotice?: string | null;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const editor = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (servingsOpen)
      editor.current
        ?.querySelector<HTMLButtonElement>("button:not(:disabled)")
        ?.focus({ preventScroll: true });
  }, [servingsOpen]);
  const save = useRef(onSetMealServings);
  useLayoutEffect(() => {
    save.current = onSetMealServings;
  }, [onSetMealServings]);
  const [pending, setPending] = useState<number | null | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [error, setError] = useState<{ value: number | null } | null>(null);
  const queued = useRef<{ value: number | null; sequence: number } | null>(
    null,
  );
  const sequence = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlight = useRef<Promise<boolean> | null>(null);
  const unmounted = useRef(false);
  const count =
    pending === undefined
      ? requestedServings
      : (pending ?? defaultServings ?? requestedServings);
  const custom =
    pending === undefined ? servingsOverride !== undefined : pending !== null;
  const label = `${title} on ${date}`;
  const disabled = finishing || servingsDisabled;

  function flush(): Promise<boolean> {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    if (inFlight.current)
      return inFlight.current.then((success) =>
        queued.current ? flush() : success,
      );
    const next = queued.current;
    if (!next || !save.current) return Promise.resolve(true);
    queued.current = null;
    setSaving(true);
    const request = (async () => {
      try {
        await save.current!(date, next.value);
        track("meal_servings_changed", { servings_override: next.value });
        if (sequence.current === next.sequence) {
          setPending(undefined);
          setError(null);
        }
        return true;
      } catch {
        if (sequence.current === next.sequence) {
          setPending(undefined);
          setError({ value: next.value });
          toast.error(
            "Foodedo couldn’t update those servings. The previous amount is kept.",
          );
        }
        return false;
      } finally {
        inFlight.current = null;
        setSaving(false);
      }
    })();
    inFlight.current = request;
    return request.then(async (success) => {
      if (queued.current && (!timer.current || unmounted.current))
        return flush();
      return success;
    });
  }
  // Navigation must not discard a count still waiting for its debounce.
  useEffect(() => {
    unmounted.current = false;
    return () => {
      unmounted.current = true;
      void flush();
    };
    // The queue and save callback are refs; this is an unmount cleanup only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function update(value: number | null) {
    if (!save.current || disabled) return;
    queued.current = { value, sequence: ++sequence.current };
    setPending(value);
    setError(null);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = null;
      void flush();
    }, MEAL_SERVINGS_DEBOUNCE_MS);
  }

  return (
    <div
      className={servingsOpen ? "mt-3 rounded-md bg-leaf-soft p-4" : "pl-23"}
    >
      <button
        ref={trigger}
        type="button"
        aria-label={`Change servings for ${label}`}
        aria-expanded={servingsOpen}
        aria-controls={servingsOpen ? id : undefined}
        style={servingsOpen ? { display: "none" } : undefined}
        disabled={servingsDisabled}
        onClick={() => onServingsOpenChange?.(true)}
        className={`flex min-h-11 items-center gap-1 rounded-sm text-13 font-normal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cadmium ${custom ? "text-leaf" : "text-graphite"}`}
      >
        {count} {count === 1 ? "serving" : "servings"}
        {custom ? " · Custom" : ""}
        {onSetMealServings ? (
          <ChevronDown aria-hidden="true" className="size-3.5" />
        ) : null}
      </button>
      {servingsOpen ? (
        <div
          ref={editor}
          id={id}
          role="group"
          aria-label={`Servings for ${label}`}
          className="flex flex-col gap-3"
        >
          <div className="flex items-center justify-between gap-2 text-14 font-semibold">
            <span>Servings for this meal</span>
            {custom ? <span className="text-12 text-leaf">Custom</span> : null}
          </div>
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="icon"
                className="size-11 rounded-sm p-0"
                aria-label={`Decrease servings for ${label}`}
                disabled={disabled || count <= MINIMUM_PLAN_SERVINGS}
                onClick={() => void update(count - 1)}
              >
                <Minus aria-hidden="true" className="size-4" />
              </Button>
              <output
                aria-live="polite"
                aria-label={`Serving count for ${label}`}
                className="w-11 text-center text-24 font-semibold"
              >
                {count}
              </output>
              <Button
                variant="secondary"
                size="icon"
                className="size-11 rounded-sm p-0"
                aria-label={`Increase servings for ${label}`}
                disabled={disabled || count >= MAXIMUM_PLAN_SERVINGS}
                onClick={() => void update(count + 1)}
              >
                <Plus aria-hidden="true" className="size-4" />
              </Button>
            </div>
            <Button
              variant="leaf"
              className="h-11 rounded-sm px-4 text-14 font-semibold"
              disabled={finishing}
              onClick={() => {
                setFinishing(true);
                void flush()
                  .then((success) => {
                    if (success) {
                      onServingsOpenChange?.(false);
                      requestAnimationFrame(() => trigger.current?.focus());
                    }
                  })
                  .finally(() => setFinishing(false));
              }}
            >
              Done
            </Button>
          </div>
          <p className="text-13 leading-4.5 text-graphite">
            {quantityNotice ??
              "Recipe quantities and Shopping update with this meal."}
          </p>
          {custom ? (
            <button
              type="button"
              className="min-h-11 self-start text-14 font-semibold text-leaf underline focus-visible:outline-2 focus-visible:outline-cadmium"
              disabled={disabled}
              onClick={() => void update(null)}
            >
              Use plan default ({defaultServings})
            </button>
          ) : (
            <p className="flex min-h-11 items-center text-14 text-graphite">
              Following plan default ({defaultServings})
            </p>
          )}
          {saving ? (
            <p role="status" className="text-13 text-leaf">
              Updating servings…
            </p>
          ) : null}
          {error ? (
            <div
              role="alert"
              className="flex items-center justify-between gap-2 text-13 text-cadmium"
            >
              <span>Couldn’t save. Previous amount kept.</span>
              <button
                type="button"
                className="min-h-11 font-semibold underline"
                disabled={disabled}
                onClick={() => void update(error.value)}
              >
                Retry
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
