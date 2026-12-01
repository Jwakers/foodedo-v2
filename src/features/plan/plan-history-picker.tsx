"use client";

import { useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronRight,
  LoaderCircle,
  X,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerBody,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer";
import { formatPlanDateRange } from "@/lib/domain/plan-display";
import type { ActiveWeekPlanSummary } from "./active-week";

export function PlanHistoryPicker({
  plan,
  plans,
  historyLoading = false,
  disabled = false,
  onSelectPlan,
}: {
  plan: ActiveWeekPlanSummary;
  plans: readonly ActiveWeekPlanSummary[];
  historyLoading?: boolean;
  disabled?: boolean;
  onSelectPlan: (id: string, signal?: AbortSignal) => void | Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const request = useRef(0);
  const selectionAbort = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      request.current++;
      selectionAbort.current?.abort();
    },
    [],
  );
  const current = plans.find((option) => option.status === "active");
  const previous = plans
    .filter((option) => option.status === "archived")
    .toSorted((a, b) => b.startDate.localeCompare(a.startDate));

  function handleOpenChange(nextOpen: boolean) {
    // Dismissing invalidates completion feedback from an older request.
    request.current++;
    selectionAbort.current?.abort();
    setPendingId(null);
    setError(null);
    setOpen(nextOpen);
  }

  async function select(id: string) {
    if (id === plan._id) {
      handleOpenChange(false);
      return;
    }
    const attempt = ++request.current;
    const controller = new AbortController();
    selectionAbort.current = controller;
    setPendingId(id);
    setError(null);
    try {
      await onSelectPlan(id, controller.signal);
      if (request.current === attempt) handleOpenChange(false);
    } catch {
      if (request.current === attempt) {
        setPendingId(null);
        setError("We couldn’t open that plan. Please try again.");
      }
    }
  }

  return (
    <Drawer open={open} onOpenChange={handleOpenChange}>
      <DrawerTrigger
        disabled={disabled}
        aria-label={`Choose plan, ${formatPlanDateRange(plan)}, ${plan.status === "active" ? "current" : "previous"}`}
        className="flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-full bg-mist px-3 text-14 font-semibold leading-5 text-ink transition-colors hover:bg-border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cadmium disabled:opacity-55"
      >
        {formatPlanDateRange(plan)}
        <ChevronDown aria-hidden="true" className="size-4.5 text-graphite" />
      </DrawerTrigger>
      <DrawerContent>
        <DrawerHeader className="items-center pt-1 pb-5">
          <div className="min-w-0">
            <DrawerTitle className="text-28 leading-8">Your plans</DrawerTitle>
            <DrawerDescription className="mt-1 text-14 leading-5">
              Revisit something you enjoyed.
            </DrawerDescription>
          </div>
          <DrawerClose asChild>
            <Button variant="quiet" size="headerIcon" aria-label="Close plans">
              <X aria-hidden="true" className="size-4.5 text-ink" />
            </Button>
          </DrawerClose>
        </DrawerHeader>
        <DrawerBody className="pb-[max(34px,env(safe-area-inset-bottom))]">
          {current ? (
            <PlanHistoryOption
              option={current}
              isCurrent
              selected={current._id === plan._id}
              pending={current._id === pendingId}
              busy={pendingId !== null}
              onSelect={select}
            />
          ) : null}
          <h2 className="mt-5 text-16 font-semibold leading-5.5 text-ink">
            Previous plans
          </h2>
          <p className="mt-1 text-14 leading-5 text-graphite">
            Open a plan to view its meals.
          </p>
          {historyLoading ? (
            <p role="status" className="py-5 text-14 text-graphite">
              Loading previous plans…
            </p>
          ) : previous.length === 0 ? (
            <p className="py-5 text-14 leading-5 text-graphite">
              Your previous plans will appear here.
            </p>
          ) : (
            <div className="mt-2">
              {previous.map((option) => (
                <PlanHistoryOption
                  key={option._id}
                  option={option}
                  isCurrent={false}
                  selected={option._id === plan._id}
                  pending={option._id === pendingId}
                  busy={pendingId !== null}
                  onSelect={select}
                />
              ))}
            </div>
          )}
          <div aria-live="polite" role="status" className="sr-only">
            {pendingId ? "Opening plan…" : ""}
          </div>
          {error ? (
            <p role="alert" className="mt-4 text-14 leading-5 text-ink">
              {error}
            </p>
          ) : null}
        </DrawerBody>
      </DrawerContent>
    </Drawer>
  );
}

function PlanHistoryOption({
  option,
  isCurrent,
  selected,
  pending,
  busy,
  onSelect,
}: {
  option: ActiveWeekPlanSummary;
  isCurrent: boolean;
  selected: boolean;
  pending: boolean;
  busy: boolean;
  onSelect: (id: string) => Promise<void>;
}) {
  const year = option.startDate.slice(0, 4);
  const endYear = option.endDate.slice(0, 4);
  const details = [
    ...(option.mealCount !== undefined
      ? [`${option.mealCount} ${option.mealCount === 1 ? "dinner" : "dinners"}`]
      : []),
    ...(!isCurrent ? ["View only"] : []),
    year === endYear ? year : `${year}–${endYear}`,
  ].join(" · ");

  return (
    <button
      key={option._id}
      type="button"
      aria-current={selected ? "true" : undefined}
      aria-busy={pending}
      disabled={busy}
      onClick={() => void onSelect(option._id)}
      className={`flex min-h-16 w-full items-center gap-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cadmium disabled:cursor-wait ${
        isCurrent
          ? "rounded-md bg-leaf-soft p-4 hover:bg-leaf-soft/75"
          : "border-b border-border py-4 hover:bg-mist/50"
      }`}
    >
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        {isCurrent ? (
          <span className="text-13 font-semibold leading-4.5 text-leaf">
            Current plan
          </span>
        ) : null}
        <span
          className={`${isCurrent ? "text-18" : "text-16"} font-semibold leading-6 text-ink`}
        >
          {formatPlanDateRange(option)}
        </span>
        <span className="text-14 leading-5 text-graphite">{details}</span>
      </span>
      <span
        className="flex size-6 shrink-0 items-center justify-center"
        aria-hidden="true"
      >
        {pending ? (
          <LoaderCircle className="size-5 animate-spin motion-reduce:animate-none text-leaf" />
        ) : selected ? (
          <Check className="size-5.5 text-leaf" />
        ) : (
          <ChevronRight className="size-4.5 text-graphite" />
        )}
      </span>
    </button>
  );
}
