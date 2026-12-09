"use client";

import { normaliseIngredientName } from "@/lib/domain/ingredient-names";
import { track } from "@/lib/analytics";
import { useId, useState, type ReactNode, type Ref } from "react";
import { ArrowLeft, Leaf, Plus, X } from "lucide-react";
import { SearchInput } from "@/components/ui/search-input";
import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerBody,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer";
import {
  ingredientKeysForMeal,
  matchingPlanIngredients,
  MAX_PLAN_INGREDIENTS,
  planIngredientKey,
  planIngredientLabel,
  type PlanIngredient,
} from "@/lib/domain/ingredient-helpers";
import { usePlanIngredients } from "./plan-ingredient-reuse";

export function PlanIngredientTags({
  meal,
  id,
}: {
  id?: string;
  meal: Parameters<typeof ingredientKeysForMeal>[0];
}) {
  const selected = usePlanIngredients();
  const matches = matchingPlanIngredients(meal, selected);
  if (!matches.length) return null;
  return (
    <span
      id={id}
      role="list"
      className="mt-1 flex flex-wrap gap-1.5"
      aria-label="Ingredients you said you have"
    >
      {matches.map((ingredient) => (
        <span
          role="listitem"
          key={planIngredientKey(ingredient)}
          className="inline-flex max-w-full items-center gap-1.25 rounded-full bg-leaf-soft px-2 py-1 text-13 leading-4.75 font-semibold text-leaf"
        >
          <Leaf
            aria-hidden="true"
            className="size-3.5 shrink-0"
            strokeWidth={1.8}
          />
          <span>{planIngredientLabel(ingredient)}</span>
        </span>
      ))}
    </span>
  );
}

function IngredientEntryTile({
  value,
  action,
}: {
  value: readonly PlanIngredient[];
  action: ReactNode;
}) {
  return (
    <div className="mb-5 flex items-center gap-3 rounded-md bg-leaf-soft px-3.5 py-3">
      <div className="min-w-0 flex-1">
        <p className="text-15 font-semibold text-ink">
          Cook from what you have
        </p>
        <p className="mt-0.5 text-14 leading-5.5 text-graphite">
          {value.length
            ? value.map(planIngredientLabel).join(" · ")
            : "Optional · Add ingredients you’d like to use"}
        </p>
      </div>
      {action}
    </div>
  );
}

export function PlanIngredientEntry({
  value,
  options,
  onChange,
  onManage,
  disabled,
  buttonRef,
}: {
  value: PlanIngredient[];
  options: readonly PlanIngredient[];
  onChange: (value: PlanIngredient[]) => void;
  /** Host drawer supplies an internal pane, avoiding a nested modal. */
  onManage?: () => void;
  disabled?: boolean;
  buttonRef?: Ref<HTMLButtonElement>;
}) {
  const [open, setOpen] = useState(false);
  const action = (
    <Button
      ref={buttonRef}
      variant="inline"
      className="min-h-11 shrink-0"
      disabled={disabled}
      aria-label={
        value.length ? "Edit ingredients to use" : "Add ingredients to use"
      }
      onClick={onManage}
    >
      {value.length ? "Edit" : "Add"}
    </Button>
  );
  if (onManage) return <IngredientEntryTile value={value} action={action} />;
  return (
    <Drawer open={open} onOpenChange={setOpen}>
      <IngredientEntryTile
        value={value}
        action={<DrawerTrigger asChild>{action}</DrawerTrigger>}
      />
      <DrawerContent className="h-[min(92dvh,54rem)] max-h-[92dvh]">
        {open ? (
          <PlanIngredientPicker
            value={value}
            options={options}
            onCancel={() => setOpen(false)}
            onApply={(next) => {
              onChange(next);
              setOpen(false);
            }}
          />
        ) : null}
      </DrawerContent>
    </Drawer>
  );
}

export function PlanIngredientPicker({
  value,
  options,
  onCancel,
  onApply,
  header,
}: {
  header?: ReactNode;
  value: PlanIngredient[];
  options: readonly PlanIngredient[];
  onCancel: () => void;
  onApply: (value: PlanIngredient[]) => void;
}) {
  const id = useId();
  const [selected, setSelected] = useState(value);
  const [query, setQuery] = useState("");
  const selectedKeys = new Set(selected.map(planIngredientKey));
  const distinct = [
    ...new Map(
      options.map((ingredient) => [planIngredientKey(ingredient), ingredient]),
    ).values(),
  ];
  const words = normaliseIngredientName(query).split(/\s+/).filter(Boolean);
  const matches = distinct
    .filter(
      (ingredient) =>
        !selectedKeys.has(planIngredientKey(ingredient)) &&
        words.every((word) =>
          planIngredientLabel(ingredient).toLowerCase().includes(word),
        ),
    )
    .toSorted((a, b) =>
      planIngredientLabel(a).localeCompare(planIngredientLabel(b)),
    )
    .slice(0, 12);
  return (
    <>
      {header ?? (
        <DrawerHeader className="flex-col items-stretch gap-4">
          <Button
            variant="inline"
            className="min-h-11 self-start"
            onClick={onCancel}
          >
            <ArrowLeft aria-hidden="true" className="size-4" /> Back
          </Button>
          <div>
            <DrawerTitle>What do you have?</DrawerTitle>
            <DrawerDescription className="mt-2">
              Add ingredients you’d like to use in this plan.
            </DrawerDescription>
          </div>
        </DrawerHeader>
      )}
      <DrawerBody className="min-h-0 flex-1">
        <label htmlFor={id} className="sr-only">
          Search ingredients
        </label>
        <SearchInput
          variant="outline"
          id={id}
          value={query}
          onValueChange={setQuery}
          placeholder="Search ingredients, e.g. spinach"
          clearLabel="Clear ingredient search"
          maxLength={160}
        />
        <p className="mt-5 text-13 font-semibold text-graphite" role="status">
          {selected.length
            ? `${selected.length} ingredient${selected.length === 1 ? "" : "s"} added`
            : "No ingredients added"}
        </p>
        <ul aria-label="Ingredients for this plan" className="mt-2">
          {selected.map((ingredient) => (
            <li
              key={planIngredientKey(ingredient)}
              className="flex min-h-19 items-center justify-between gap-3 border-b border-border py-3"
            >
              <span className="text-16 font-semibold">
                {planIngredientLabel(ingredient)}
              </span>
              <Button
                variant="ghost"
                size="rowIcon"
                aria-label={`Remove ${planIngredientLabel(ingredient)}`}
                onClick={() =>
                  setSelected((current) =>
                    current.filter(
                      (item) =>
                        planIngredientKey(item) !==
                        planIngredientKey(ingredient),
                    ),
                  )
                }
              >
                <X aria-hidden="true" className="size-5" />
              </Button>
            </li>
          ))}
        </ul>
        {words.length > 0 || selected.length === 0 ? (
          <>
            <p className="mt-6 text-13 font-semibold text-graphite">
              {words.length ? "Matching ingredients" : "Suggestions"}
            </p>
            <ul aria-label="Ingredient suggestions">
              {matches.map((ingredient) => (
                <li key={planIngredientKey(ingredient)}>
                  <button
                    type="button"
                    disabled={selected.length >= MAX_PLAN_INGREDIENTS}
                    onClick={() => {
                      setSelected((current) => [...current, ingredient]);
                      setQuery("");
                    }}
                    className="flex min-h-16 w-full items-center justify-between gap-3 border-b border-border py-3 text-left text-16 focus-visible:outline-2 focus-visible:outline-cadmium disabled:opacity-50"
                  >
                    <span>{planIngredientLabel(ingredient)}</span>
                    <Plus
                      aria-hidden="true"
                      className="size-5 shrink-0 text-leaf"
                    />
                  </button>
                </li>
              ))}
            </ul>
            {matches.length === 0 ? (
              <p className="py-5 text-14 text-graphite" role="status">
                No ingredient found. Try a simpler name.
              </p>
            ) : null}
          </>
        ) : null}
        {selected.length >= MAX_PLAN_INGREDIENTS ? (
          <p className="mt-3 text-14 text-graphite">
            Choose up to {MAX_PLAN_INGREDIENTS} ingredients for this plan.
          </p>
        ) : null}
      </DrawerBody>
      <DrawerFooter>
        <p className="mb-2 text-13 text-graphite">
          For this plan only. No amounts needed.
        </p>
        <Button
          className="w-full"
          onClick={() => {
            onApply(selected);
            const original = new Set(value.map(planIngredientKey));
            if (
              selected.length !== value.length ||
              selected.some((item) => !original.has(planIngredientKey(item)))
            )
              track("plan_ingredients_applied", {
                ingredient_count: selected.length,
              });
          }}
        >
          {selected.length
            ? "Use these ingredients"
            : "Continue without adding"}
        </Button>
      </DrawerFooter>
    </>
  );
}
