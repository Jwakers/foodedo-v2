"use client";

import { track, safePath } from "@/lib/analytics";
import { formatRecipeHeading } from "@/lib/domain/recipe-headings";
import {
  ArrowLeft,
  CalendarPlus,
  ChevronRight,
  FilePenLine,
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
import { usePlanThisMeal } from "@/features/plan/use-plan-this-meal";
import type { PlanThisMealDay } from "@/lib/domain/plan-this-meal";
import { cn } from "@/lib/utils/cn";

export function PlanThisMeal({
  meal,
}: {
  meal: { id: string; version: number; title: string };
}) {
  const planner = usePlanThisMeal({
    catalogueMealId: meal.id,
    catalogueVersion: meal.version,
  });

  return (
    <Drawer
      open={planner.isOpen}
      onOpenChange={(open) => {
        if (!open) planner.closePlanner();
      }}
    >
      <DrawerTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          className="w-full"
          disabled={!planner.isReady || planner.isOpening}
          aria-busy={planner.isOpening || undefined}
          onClick={() => {
            track("try_foodedo_clicked", {
              source_path: safePath(window.location.pathname),
              cta_location: "recipe_planner",
            });
            void planner.openPlanner();
          }}
        >
          <CalendarPlus
            aria-hidden="true"
            className="size-4.5"
            strokeWidth={2}
          />
          Plan this meal
        </Button>
      </DrawerTrigger>

      <DrawerContent>
        <DrawerHeader>
          {planner.view === "slots" && planner.canChooseDestination ? (
            <Button
              key={planner.view}
              autoFocus
              type="button"
              variant="ghost"
              size="headerIcon"
              aria-label="Back to plan choices"
              disabled={planner.planningDate !== null || planner.isAddingDay}
              onClick={planner.back}
            >
              <ArrowLeft aria-hidden="true" className="size-5" />
            </Button>
          ) : null}
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <DrawerTitle>Plan this meal</DrawerTitle>
            <DrawerDescription>
              {planner.view === "slots"
                ? `${planner.targetLabel} is full. Choose a meal to replace with ${formatRecipeHeading(meal.title)}.`
                : `Choose where to add ${formatRecipeHeading(meal.title)}.`}
            </DrawerDescription>
          </div>
          <DrawerClose asChild>
            <Button variant="ghost" size="headerIcon" aria-label="Close">
              <X aria-hidden="true" className="size-5" />
            </Button>
          </DrawerClose>
        </DrawerHeader>
        <DrawerBody>
          {planner.view === "destinations" ? (
            <div className="pb-4">
              {planner.hasCurrentPlan ? (
                <PlanDestination
                  autoFocus
                  title="Current plan"
                  description="Add to the plan you’re using now."
                  icon={<CalendarPlus aria-hidden="true" className="size-5" />}
                  onSelect={() => void planner.chooseCurrentPlan()}
                />
              ) : null}
              {planner.hasDraft ? (
                <PlanDestination
                  autoFocus={!planner.hasCurrentPlan}
                  title="Draft plan"
                  description="Keep working on your unsaved plan."
                  icon={<FilePenLine aria-hidden="true" className="size-5" />}
                  onSelect={() => void planner.chooseDraft()}
                />
              ) : null}
            </div>
          ) : planner.view === "adding" ? (
            <p role="status" className="py-6 text-14 text-graphite">
              Adding meal to your plan…
            </p>
          ) : planner.view === "create" ? (
            <div className="flex flex-col gap-4 py-4">
              <div>
                <h3 className="font-display text-20 font-semibold text-ink">
                  Create a plan?
                </h3>
                <p className="mt-2 text-14 leading-6 text-graphite">
                  Start a plan with {formatRecipeHeading(meal.title)}. You can
                  add more meals whenever you’re ready.
                </p>
              </div>
              <Button
                disabled={planner.isCreating}
                aria-busy={planner.isCreating || undefined}
                onClick={() => void planner.createPlan()}
              >
                {planner.isCreating
                  ? "Creating plan…"
                  : "Create plan and add meal"}
              </Button>
            </div>
          ) : (
            <>
              <ul>
                {planner.days.map((day) => (
                  <li key={day.date}>
                    <PlanDayOption
                      day={day}
                      mealId={meal.id}
                      isPlanning={planner.planningDate === day.date}
                      disabled={
                        planner.planningDate !== null || planner.isAddingDay
                      }
                      onSelect={() => void planner.planOnDate(day.date)}
                    />
                  </li>
                ))}
              </ul>
            </>
          )}
        </DrawerBody>
      </DrawerContent>
    </Drawer>
  );
}

function PlanDestination({
  autoFocus,
  title,
  description,
  icon,
  onSelect,
}: {
  autoFocus?: boolean;
  title: string;
  description: string;
  icon: React.ReactNode;
  onSelect: () => void;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      onClick={onSelect}
      autoFocus={autoFocus}
      className="h-auto min-h-20 w-full justify-start gap-3 rounded-none border-b border-border px-0 py-4 text-left whitespace-normal"
    >
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-leaf-soft text-leaf">
        {icon}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="font-display text-16 font-semibold text-ink">
          {title}
        </span>
        <span className="text-12 font-normal leading-5 text-graphite">
          {description}
        </span>
      </span>
      <ChevronRight
        aria-hidden="true"
        className="size-4 shrink-0 text-graphite"
      />
    </Button>
  );
}

function PlanDayOption({
  day,
  mealId,
  isPlanning,
  disabled,
  onSelect,
}: {
  day: PlanThisMealDay;
  mealId: string;
  isPlanning: boolean;
  disabled: boolean;
  onSelect: () => void;
}) {
  const isThisMeal = day.planned?.catalogueMealId === mealId;
  const action = isThisMeal ? "Planned" : day.planned ? "Replace" : "Add";

  return (
    <Button
      type="button"
      variant="ghost"
      disabled={disabled || isThisMeal}
      aria-busy={isPlanning || undefined}
      aria-label={
        isThisMeal
          ? `${formatRecipeHeading(day.planned!.title)} is already in this slot`
          : day.planned
            ? `Replace ${formatRecipeHeading(day.planned.title)}`
            : "Add a meal"
      }
      className="h-auto min-h-16 w-full justify-start gap-3 rounded-none border-b border-border px-0 py-2.5 text-left font-normal hover:bg-transparent disabled:cursor-default disabled:opacity-100"
      onClick={onSelect}
    >
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate font-display text-16 font-semibold tracking-card text-ink">
          {day.planned ? formatRecipeHeading(day.planned.title) : "Add a meal"}
        </span>
        <span className="text-12 text-graphite">
          {isThisMeal
            ? "Already this meal"
            : day.planned
              ? "Replaces this meal"
              : "Empty slot"}
        </span>
      </span>
      <span
        className={cn(
          "flex h-6.5 shrink-0 items-center rounded-sm px-2.5 text-10 font-semibold whitespace-nowrap",
          isThisMeal
            ? "bg-mist text-graphite"
            : day.planned
              ? "bg-mist text-ink"
              : "bg-leaf text-paper",
          isPlanning && "opacity-55",
        )}
      >
        {isPlanning ? "Planning…" : action}
      </span>
    </Button>
  );
}
