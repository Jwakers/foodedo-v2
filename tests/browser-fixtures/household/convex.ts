import { getFixtureIdentity } from "./auth";
import { useState, useSyncExternalStore } from "react";
import { getFunctionName, type FunctionReference } from "convex/server";
const listeners = new Set<() => void>();
let revision = 0;
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};
const change = () => {
  revision++;
  listeners.forEach((fn) => fn());
};
window.addEventListener("fixture:plan-change", change);
const meal = (shared: boolean) => ({
  id: shared ? "family-meal" : "private-meal",
  version: 1,
  slug: shared ? "family-meal" : "private-meal",
  position: 0,
  title: shared ? "Family tomato pasta" : "Private work-trip dinner",
  description: "A simple dinner",
  ...(sessionStorage.getItem("fixture:review-images") === "true"
    ? { imageSrc: "/images/recipes/fish-tacos.webp" }
    : {}),
  proteinCategory: "meat-free",
  servings: shared ? 4 : 1,
  prepMinutes: 5,
  cookMinutes: 15,
  ingredients: [
    {
      id: "i",
      name: "parsley",
      quantity: "1",
      shoppingCategory: "fruit_and_veg",
    },
  ],
  steps: [{ id: "s", text: "Cook dinner." }],
});
const packLeftoversScenario = () =>
  new URLSearchParams(location.search).has("pack-leftovers");
const minceLine = (quantity: string) => ({
  id: "mince",
  name: "beef mince",
  shoppingCategory: "meat_and_fish",
  quantity,
  unit: "g",
});
const selectorTitles = [
  "Creamy Beef Stroganoff with Mushrooms",
  "Crispy Fish Tacos with Crunchy Lime Slaw",
  "Lemon and Garlic Roasted Chicken with Potatoes",
  "Pan-Fried Mackerel with Lemon, Fresh Herbs and Buttered New Potatoes",
];
function selectorSlots(shared: boolean) {
  const params = new URLSearchParams(location.search);
  const count = Math.min(12, Math.max(1, Number(params.get("selector")) || 1));
  return Array.from({ length: count }, (_, index) => ({
    _id: `${shared ? "shared" : "private"}-selector-slot-${index}`,
    date: `2030-${sessionStorage.getItem("fixture:rebase") === "true" ? "12" : "11"}-${String(index + 1).padStart(2, "0")}`,
    recipeId:
      params.get("source") === "catalogue"
        ? undefined
        : `${shared ? "shared" : "private"}-selector-recipe-${index}`,
    isAvailable:
      params.get("unavailable") !== "all" &&
      String(index) !== sessionStorage.getItem("fixture:hide-slot"),
    catalogueMealId: `selector-meal-${index}`,
    catalogueVersion: index + 1,
    catalogueMealSlug: `selector-meal-${index}`,
    title: selectorTitles[index % selectorTitles.length]!,
    description:
      params.get("description") === "missing"
        ? null
        : params.get("description") === "long"
          ? "Tender, golden ingredients with a rich sauce, fresh herbs and seasonal vegetables, served with buttery potatoes and a bright lemon dressing for a relaxed and satisfying evening meal. This deliberately long description must stay within two lines."
          : "A satisfying dinner with fresh herbs and seasonal vegetables.",
    imageSrc:
      params.get("images") === "missing"
        ? null
        : [
            "/images/welcome/pasta-primavera.webp",
            "/images/recipes/fish-tacos.webp",
            "/images/welcome/chicken-shawarma.webp",
            "/images/welcome/chickpea-curry.webp",
          ][index % 4]!,
    prepMinutes: params.get("timing") === "missing" ? null : 5,
    cookMinutes: params.get("timing") === "missing" ? null : 20 + index,
    status: "planned",
  }));
}
const plan = (shared: boolean) => ({
  _id:
    sessionStorage.getItem("fixture:new-plan") ??
    (shared ? "shared-plan" : "private-plan"),
  startDate: "2030-11-01",
  endDate: "2030-11-03",
  servings: shared
    ? Number(sessionStorage.getItem("fixture:servings") ?? 4)
    : 1,
  updatedAt: Number(sessionStorage.getItem("fixture:plan-revision") ?? 1),
  status:
    new URLSearchParams(location.search).get("archived") === "true"
      ? "archived"
      : "active",
  hasActivePlanConflict: false,
  mealSlots: new URLSearchParams(location.search).has("selector")
    ? selectorSlots(shared)
    : [
        {
          _id: shared ? "shared-slot" : "private-slot",
          slotId: shared ? "shared-slot" : "private-slot",
          date: "2030-11-01",
          servingsOverride: JSON.parse(
            sessionStorage.getItem("fixture:meal-servings") ?? "{}",
          )["2030-11-01"],
          servings: packLeftoversScenario() ? 4 : meal(shared).servings,
          servingScaling: "safe",
          recipeId: shared ? "shared-recipe" : "private-recipe",
          isAvailable:
            new URLSearchParams(location.search).get("unavailable") !== "first",
          catalogueMealId: meal(shared).id,
          catalogueVersion: 1,
          catalogueMealSlug: shared ? meal(shared).slug : null,
          ingredientNames: packLeftoversScenario()
            ? [minceLine("750")]
            : undefined,
          title: meal(shared).title,
          description: "A simple dinner",
          imageSrc: null,
          prepMinutes: 5,
          cookMinutes: 15,
          status: "planned",
        },
        ...(new URLSearchParams(location.search).get("meals") === "multiple"
          ? [
              {
                _id: "second-slot",
                slotId: "second-slot",
                date: "2030-11-02",
                servingsOverride: JSON.parse(
                  sessionStorage.getItem("fixture:meal-servings") ?? "{}",
                )["2030-11-02"],
                servings: 4,
                servingScaling: "safe",
                recipeId: "second-recipe",
                isAvailable: true,
                catalogueMealId: "private-meal",
                catalogueVersion: 1,
                catalogueMealSlug: "private-meal",
                title: "Another plan dinner",
                description: "Another dinner",
                imageSrc: null,
                prepMinutes: 10,
                cookMinutes: 20,
                status: "planned",
              },
            ]
          : []),
      ],
});
const makeItem = (shared: boolean) => ({
  _id: shared ? "shared-item" : "private-item",
  name: shared ? "Parsley" : "Cauliflower",
  displayName: shared ? "Parsley" : "Cauliflower",
  category: "fruit_and_veg",
  detailLines: [],
  sources: [
    {
      recipeId: shared ? "shared-recipe" : "private-recipe",
      recipeTitle: meal(shared).title,
      date: "2030-11-01",
      amount: "1 bunch",
    },
  ],
  origin: "derived",
  treatment: "required",
  included: true,
  checked: false,
  deletedAt: null as number | null,
  order: 0,
});
const sharedItem = makeItem(true),
  privateItem = makeItem(false);
const list = (shared: boolean) => ({
  _id: shared ? "shared-list" : "private-list",
  mealPlanId: plan(shared)._id,
  startDate: "2030-11-01",
  endDate: "2030-11-03",
  mealCount: 1,
  needsSync: false,
  items: [shared ? sharedItem : privateItem],
});
export function useQuery(
  reference: FunctionReference<"query">,
  args?: unknown,
) {
  useSyncExternalStore(subscribe, () => revision);
  return queryResult(reference, args);
}

export function useQueries(
  queries: Record<string, { query: FunctionReference<"query">; args: unknown }>,
) {
  // Convex restarts its subscription during render when the query map changes.
  const [previousQueries, setPreviousQueries] = useState(queries);
  if (previousQueries !== queries) setPreviousQueries(queries);
  useSyncExternalStore(subscribe, () => revision);
  return Object.fromEntries(
    Object.entries(queries).map(([key, value]) => [
      key,
      queryResult(value.query, value.args),
    ]),
  );
}

function queryResult(reference: FunctionReference<"query">, args?: unknown) {
  if (args === "skip") return undefined;
  const data = args as
    | {
        householdId?: string;
        meals?: unknown[];
        authSubject?: string;
        recipeId?: string;
      }
    | undefined;
  const shared = !!data?.householdId;
  switch (getFunctionName(reference)) {
    case "onboarding:getState":
      return {
        retired: [
          ...new Set([
            ...(new URLSearchParams(location.search).get("plan") !== "empty"
              ? ["home"]
              : []),
            ...JSON.parse(
              sessionStorage.getItem(`fixture:retired:${data?.authSubject}`) ??
                "[]",
            ),
          ]),
        ],
        firstSavedPlanId:
          new URLSearchParams(location.search).get("introduction") === "first"
            ? "shared-plan"
            : undefined,
      };
    case "households:current":
      if (
        sessionStorage.getItem("fixture:join-journey") === "true" &&
        sessionStorage.getItem("fixture:joined") !== "true"
      )
        return null;
      if (new URLSearchParams(location.search).get("members") === "none")
        return null;
      if (new URLSearchParams(location.search).get("members") === "loading")
        return undefined;
      return {
        _id: "household-one",
        members: [
          { userId: "alice", name: "Alice" },
          ...(new URLSearchParams(location.search).get("members") === "solo"
            ? []
            : [{ userId: "bob", name: "Bob" }]),
        ],
      };
    case "households:previewInvite":
      return {
        status:
          new URLSearchParams(location.search).get("inviteStatus") ?? "ready",
        householdId: "household-one",
        inviterName: "Bob",
      };
    case "mealPlans:getCurrent":
      if (getFixtureIdentity() === "guest")
        throw new Error("An unauthenticated plan query must be skipped.");
      return new URLSearchParams(location.search).get("plan") === "empty"
        ? null
        : plan(shared);
    case "mealPlans:getRecentArchivedSummaries":
      return new URLSearchParams(location.search).get("history") === "available"
        ? [
            {
              _id: shared ? "shared-archive" : "private-archive",
              startDate: "2030-10-25",
              endDate: "2030-10-27",
              status: "archived",
            },
          ]
        : [];
    case "mealPlans:getArchived": {
      const current = plan(shared);
      return {
        ...current,
        _id: shared ? "shared-archive" : "private-archive",
        startDate: "2030-10-25",
        endDate: "2030-10-27",
        status: "archived",
        mealSlots: current.mealSlots.map((slot) => ({
          ...slot,
          date: "2030-10-25",
        })),
      };
    }
    case "mealPlans:getRegenerationProposal":
      sessionStorage.setItem("fixture:proposal-requested", "true");
      return {
        status: "ready",
        sourcePlanId: plan(shared)._id,
        sourceUpdatedAt: plan(shared).updatedAt,
        variant: 1,
        mealSlots: plan(shared).mealSlots.map((slot) => ({
          ...slot,
          isChanged: true,
          previousTitle: "Previous dinner",
        })),
      };
    case "mealPlans:getCatalogueSelectionSignals":
      if (sessionStorage.getItem("fixture:selection-signals") === "enabled")
        return [
          {
            catalogueMealId: "family-meal",
            isSaved: true,
            savedByMemberKeys: ["member-0", "member-1"],
            dismissalCount: 0,
          },
        ];
      return [];
    case "recipes:getMine": {
      if (
        data?.recipeId !== "shared-recipe" &&
        data?.recipeId !== "private-recipe" &&
        !(packLeftoversScenario() && data?.recipeId === "second-recipe")
      )
        return null;
      const recipe = meal(data.recipeId !== "private-recipe");
      return {
        ...recipe,
        _id: data.recipeId,
        ingredients: packLeftoversScenario()
          ? [minceLine(data.recipeId === "second-recipe" ? "250" : "750")]
          : recipe.ingredients.map((line) => ({
              ...line,
              name: "fresh basil",
            })),
        reviewIssues: [],
        source: {
          type: "catalogue",
          catalogueMealId: recipe.id,
          catalogueVersion: recipe.version,
        },
      };
    }
    case "recipes:listSavedCatalogueMeals":
      return [];
    case "catalogue:list":
      return {
        page: [meal(true), meal(false)],
        isDone: true,
        continueCursor: "",
      };
    case "catalogue:getDiscovery":
      return [];
    case "catalogue:getCurrent":
      return { meals: [meal(true), meal(false)] };
    case "catalogue:getMeals":
      return [meal(true), meal(false)];
    case "catalogue:getMeal":
      return packLeftoversScenario()
        ? { ...meal(true), ingredients: [minceLine("750")] }
        : meal(true);
    case "planningPreferences:getCurrent":
      return null;
    case "shoppingLists:getCurrent":
      return {
        status: "ready",
        currentMealPlanId: plan(shared)._id,
        startDate: "2030-11-01",
        endDate: "2030-11-03",
        mealCount: 1,
        list: list(shared),
      };
    case "shoppingLists:getRecentSummaries":
      return [
        {
          _id: list(shared)._id,
          startDate: "2030-11-01",
          endDate: "2030-11-03",
          status: "active",
          itemCount: 1,
          checkedCount: 0,
          mealCount: 1,
          createdAt: 1,
        },
      ];
    default:
      return null;
  }
}
export function useMutation(reference: FunctionReference<"mutation">) {
  const mutate = async (args: Record<string, unknown>) => {
    const name = getFunctionName(reference);
    if (name === "mealPlans:setMealServings") {
      const writes = JSON.parse(
        sessionStorage.getItem("fixture:serving-writes") ?? "[]",
      );
      writes.push(args);
      sessionStorage.setItem("fixture:serving-writes", JSON.stringify(writes));
      await new Promise((resolve) =>
        setTimeout(
          resolve,
          Number(new URLSearchParams(location.search).get("save-delay") ?? 0),
        ),
      );
      const revision = Number(
        sessionStorage.getItem("fixture:plan-revision") ?? 1,
      );
      if (args.expectedUpdatedAt !== revision)
        return { status: "plan_changed" };
      const counts = JSON.parse(
        sessionStorage.getItem("fixture:meal-servings") ?? "{}",
      );
      const date = String(args.date);
      const previousOverride = counts[date] ?? null;
      if (args.servingsOverride === null) delete counts[date];
      else counts[date] = args.servingsOverride;
      sessionStorage.setItem("fixture:meal-servings", JSON.stringify(counts));
      sessionStorage.setItem("fixture:plan-revision", String(revision + 1));
      change();
      return { status: "updated", updatedAt: revision + 1, previousOverride };
    }
    if (name === "mealPlans:planMeal" || name === "mealPlans:addPlanDay") {
      sessionStorage.setItem("fixture:planned-meal", JSON.stringify(args));
      return { status: "planned", date: args.date ?? "2030-11-04" };
    }
    if (name === "planningPreferences:updateUsual") {
      sessionStorage.setItem("fixture:usual-update", JSON.stringify(args));
      return null;
    }
    if (name === "onboarding:retire") {
      sessionStorage.setItem(
        "fixture:onboarding-syncs",
        String(
          Number(sessionStorage.getItem("fixture:onboarding-syncs") ?? 0) + 1,
        ),
      );
      if (sessionStorage.getItem("fixture:fail-onboarding-once") === "true") {
        sessionStorage.removeItem("fixture:fail-onboarding-once");
        throw new Error("Simulated unavailable connection");
      }
      const key = `fixture:retired:${args.authSubject}`;
      const previous = JSON.parse(
        sessionStorage.getItem(key) ?? "[]",
      ) as string[];
      sessionStorage.setItem(
        key,
        JSON.stringify([
          ...new Set([...previous, ...(args.introductions as string[])]),
        ]),
      );
      change();
      return null;
    }
    if (name === "households:acceptInvite") {
      sessionStorage.setItem("fixture:joined", "true");
      change();
      // Convex subscriptions can deliver membership (and remount the keyed
      // page) before the mutation promise resumes its navigation callback.
      await new Promise((resolve) => setTimeout(resolve, 0));
      return "household-one";
    }
    if (name === "households:invite")
      return {
        token: "a".repeat(64),
        expiresAt: 2_000_000_000_000,
        cancelled: false,
      };
    const item = args.itemId === sharedItem._id ? sharedItem : privateItem;
    if (name === "shoppingLists:setItemChecked")
      item.checked = Boolean(args.checked);
    if (name === "shoppingLists:removeItem") item.deletedAt = 1;
    if (name === "shoppingLists:restoreItem") item.deletedAt = null;
    change();
    return { status: "updated" };
  };
  mutate.withOptimisticUpdate = () => mutate;
  return mutate;
}

const client = {
  async query(reference: FunctionReference<"query">, args: unknown) {
    if (getFunctionName(reference) === "mealPlans:getArchived") {
      if (sessionStorage.getItem("fixture:history-pending") === "true") {
        await new Promise<void>((resolve) =>
          window.addEventListener("fixture:history-ready", () => resolve(), {
            once: true,
          }),
        );
      }
      if (sessionStorage.getItem("fixture:history-failure") === "true") {
        throw new Error("Plan unavailable");
      }
    }
    return queryResult(reference, args);
  },
};
export function useConvex() {
  return client;
}
