/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as allergies from "../allergies.js";
import type * as catalogue from "../catalogue.js";
import type * as catalogueAdmin from "../catalogueAdmin.js";
import type * as catalogueBookmarkMigration from "../catalogueBookmarkMigration.js";
import type * as catalogueGenerationActions from "../catalogueGenerationActions.js";
import type * as catalogueIngredientLinkActions from "../catalogueIngredientLinkActions.js";
import type * as catalogueIngredientLinks from "../catalogueIngredientLinks.js";
import type * as catalogueMaintenance from "../catalogueMaintenance.js";
import type * as crons from "../crons.js";
import type * as entitlements from "../entitlements.js";
import type * as households from "../households.js";
import type * as http from "../http.js";
import type * as lib_activePlan from "../lib/activePlan.js";
import type * as lib_allergies from "../lib/allergies.js";
import type * as lib_auth from "../lib/auth.js";
import type * as lib_catalogue from "../lib/catalogue.js";
import type * as lib_catalogueBookmarks from "../lib/catalogueBookmarks.js";
import type * as lib_catalogueCuisines from "../lib/catalogueCuisines.js";
import type * as lib_catalogueGeneration_catalogue from "../lib/catalogueGeneration/catalogue.js";
import type * as lib_catalogueGeneration_config from "../lib/catalogueGeneration/config.js";
import type * as lib_catalogueGeneration_contracts from "../lib/catalogueGeneration/contracts.js";
import type * as lib_catalogueGeneration_errors from "../lib/catalogueGeneration/errors.js";
import type * as lib_catalogueGeneration_ingredientLinks from "../lib/catalogueGeneration/ingredientLinks.js";
import type * as lib_catalogueGeneration_ingredientMatching from "../lib/catalogueGeneration/ingredientMatching.js";
import type * as lib_catalogueGeneration_models from "../lib/catalogueGeneration/models.js";
import type * as lib_catalogueGeneration_pipeline from "../lib/catalogueGeneration/pipeline.js";
import type * as lib_catalogueGeneration_prompts from "../lib/catalogueGeneration/prompts.js";
import type * as lib_catalogueGeneration_revisions from "../lib/catalogueGeneration/revisions.js";
import type * as lib_catalogueGeneration_validators from "../lib/catalogueGeneration/validators.js";
import type * as lib_catalogueRecipes from "../lib/catalogueRecipes.js";
import type * as lib_clientRecipeSteps from "../lib/clientRecipeSteps.js";
import type * as lib_entitlements from "../lib/entitlements.js";
import type * as lib_importLimits from "../lib/importLimits.js";
import type * as lib_mealPlans_contracts from "../lib/mealPlans/contracts.js";
import type * as lib_mealPlans_creation from "../lib/mealPlans/creation.js";
import type * as lib_mealPlans_model from "../lib/mealPlans/model.js";
import type * as lib_mealPlans_selection from "../lib/mealPlans/selection.js";
import type * as lib_mealPlans_validation from "../lib/mealPlans/validation.js";
import type * as lib_mealPlans_views from "../lib/mealPlans/views.js";
import type * as lib_mealSelection from "../lib/mealSelection.js";
import type * as lib_onboarding from "../lib/onboarding.js";
import type * as lib_planningPreferences from "../lib/planningPreferences.js";
import type * as lib_recipeImport_apify from "../lib/recipeImport/apify.js";
import type * as lib_recipeImport_contracts from "../lib/recipeImport/contracts.js";
import type * as lib_recipeImport_corrections from "../lib/recipeImport/corrections.js";
import type * as lib_recipeImport_evaluation from "../lib/recipeImport/evaluation.js";
import type * as lib_recipeImport_extraction from "../lib/recipeImport/extraction.js";
import type * as lib_recipeImport_images from "../lib/recipeImport/images.js";
import type * as lib_recipeImport_instagram from "../lib/recipeImport/instagram.js";
import type * as lib_recipeImport_instagramProvider from "../lib/recipeImport/instagramProvider.js";
import type * as lib_recipeImport_linkedSources from "../lib/recipeImport/linkedSources.js";
import type * as lib_recipeImport_measurements from "../lib/recipeImport/measurements.js";
import type * as lib_recipeImport_models from "../lib/recipeImport/models.js";
import type * as lib_recipeImport_network from "../lib/recipeImport/network.js";
import type * as lib_recipeImport_pipeline from "../lib/recipeImport/pipeline.js";
import type * as lib_recipeImport_prompts from "../lib/recipeImport/prompts.js";
import type * as lib_recipeImport_socialSource from "../lib/recipeImport/socialSource.js";
import type * as lib_recipeImport_source from "../lib/recipeImport/source.js";
import type * as lib_recipeImport_sourceImages from "../lib/recipeImport/sourceImages.js";
import type * as lib_recipeImport_sources from "../lib/recipeImport/sources.js";
import type * as lib_recipeImport_tiktok from "../lib/recipeImport/tiktok.js";
import type * as lib_recipeImport_validation from "../lib/recipeImport/validation.js";
import type * as lib_recipeImport_youtube from "../lib/recipeImport/youtube.js";
import type * as lib_recipeIngredientUses from "../lib/recipeIngredientUses.js";
import type * as lib_recipeListing from "../lib/recipeListing.js";
import type * as lib_recipeProtein from "../lib/recipeProtein.js";
import type * as lib_recipeTimers from "../lib/recipeTimers.js";
import type * as lib_recipeValidators from "../lib/recipeValidators.js";
import type * as lib_shoppingListSync from "../lib/shoppingListSync.js";
import type * as lib_spaces from "../lib/spaces.js";
import type * as mealPlans from "../mealPlans.js";
import type * as onboarding from "../onboarding.js";
import type * as planningPreferences from "../planningPreferences.js";
import type * as recipeImportActions from "../recipeImportActions.js";
import type * as recipeImports from "../recipeImports.js";
import type * as recipes from "../recipes.js";
import type * as shoppingListReconciliation from "../shoppingListReconciliation.js";
import type * as shoppingLists from "../shoppingLists.js";
import type * as socialImportEvaluation from "../socialImportEvaluation.js";
import type * as users from "../users.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  allergies: typeof allergies;
  catalogue: typeof catalogue;
  catalogueAdmin: typeof catalogueAdmin;
  catalogueBookmarkMigration: typeof catalogueBookmarkMigration;
  catalogueGenerationActions: typeof catalogueGenerationActions;
  catalogueIngredientLinkActions: typeof catalogueIngredientLinkActions;
  catalogueIngredientLinks: typeof catalogueIngredientLinks;
  catalogueMaintenance: typeof catalogueMaintenance;
  crons: typeof crons;
  entitlements: typeof entitlements;
  households: typeof households;
  http: typeof http;
  "lib/activePlan": typeof lib_activePlan;
  "lib/allergies": typeof lib_allergies;
  "lib/auth": typeof lib_auth;
  "lib/catalogue": typeof lib_catalogue;
  "lib/catalogueBookmarks": typeof lib_catalogueBookmarks;
  "lib/catalogueCuisines": typeof lib_catalogueCuisines;
  "lib/catalogueGeneration/catalogue": typeof lib_catalogueGeneration_catalogue;
  "lib/catalogueGeneration/config": typeof lib_catalogueGeneration_config;
  "lib/catalogueGeneration/contracts": typeof lib_catalogueGeneration_contracts;
  "lib/catalogueGeneration/errors": typeof lib_catalogueGeneration_errors;
  "lib/catalogueGeneration/ingredientLinks": typeof lib_catalogueGeneration_ingredientLinks;
  "lib/catalogueGeneration/ingredientMatching": typeof lib_catalogueGeneration_ingredientMatching;
  "lib/catalogueGeneration/models": typeof lib_catalogueGeneration_models;
  "lib/catalogueGeneration/pipeline": typeof lib_catalogueGeneration_pipeline;
  "lib/catalogueGeneration/prompts": typeof lib_catalogueGeneration_prompts;
  "lib/catalogueGeneration/revisions": typeof lib_catalogueGeneration_revisions;
  "lib/catalogueGeneration/validators": typeof lib_catalogueGeneration_validators;
  "lib/catalogueRecipes": typeof lib_catalogueRecipes;
  "lib/clientRecipeSteps": typeof lib_clientRecipeSteps;
  "lib/entitlements": typeof lib_entitlements;
  "lib/importLimits": typeof lib_importLimits;
  "lib/mealPlans/contracts": typeof lib_mealPlans_contracts;
  "lib/mealPlans/creation": typeof lib_mealPlans_creation;
  "lib/mealPlans/model": typeof lib_mealPlans_model;
  "lib/mealPlans/selection": typeof lib_mealPlans_selection;
  "lib/mealPlans/validation": typeof lib_mealPlans_validation;
  "lib/mealPlans/views": typeof lib_mealPlans_views;
  "lib/mealSelection": typeof lib_mealSelection;
  "lib/onboarding": typeof lib_onboarding;
  "lib/planningPreferences": typeof lib_planningPreferences;
  "lib/recipeImport/apify": typeof lib_recipeImport_apify;
  "lib/recipeImport/contracts": typeof lib_recipeImport_contracts;
  "lib/recipeImport/corrections": typeof lib_recipeImport_corrections;
  "lib/recipeImport/evaluation": typeof lib_recipeImport_evaluation;
  "lib/recipeImport/extraction": typeof lib_recipeImport_extraction;
  "lib/recipeImport/images": typeof lib_recipeImport_images;
  "lib/recipeImport/instagram": typeof lib_recipeImport_instagram;
  "lib/recipeImport/instagramProvider": typeof lib_recipeImport_instagramProvider;
  "lib/recipeImport/linkedSources": typeof lib_recipeImport_linkedSources;
  "lib/recipeImport/measurements": typeof lib_recipeImport_measurements;
  "lib/recipeImport/models": typeof lib_recipeImport_models;
  "lib/recipeImport/network": typeof lib_recipeImport_network;
  "lib/recipeImport/pipeline": typeof lib_recipeImport_pipeline;
  "lib/recipeImport/prompts": typeof lib_recipeImport_prompts;
  "lib/recipeImport/socialSource": typeof lib_recipeImport_socialSource;
  "lib/recipeImport/source": typeof lib_recipeImport_source;
  "lib/recipeImport/sourceImages": typeof lib_recipeImport_sourceImages;
  "lib/recipeImport/sources": typeof lib_recipeImport_sources;
  "lib/recipeImport/tiktok": typeof lib_recipeImport_tiktok;
  "lib/recipeImport/validation": typeof lib_recipeImport_validation;
  "lib/recipeImport/youtube": typeof lib_recipeImport_youtube;
  "lib/recipeIngredientUses": typeof lib_recipeIngredientUses;
  "lib/recipeListing": typeof lib_recipeListing;
  "lib/recipeProtein": typeof lib_recipeProtein;
  "lib/recipeTimers": typeof lib_recipeTimers;
  "lib/recipeValidators": typeof lib_recipeValidators;
  "lib/shoppingListSync": typeof lib_shoppingListSync;
  "lib/spaces": typeof lib_spaces;
  mealPlans: typeof mealPlans;
  onboarding: typeof onboarding;
  planningPreferences: typeof planningPreferences;
  recipeImportActions: typeof recipeImportActions;
  recipeImports: typeof recipeImports;
  recipes: typeof recipes;
  shoppingListReconciliation: typeof shoppingListReconciliation;
  shoppingLists: typeof shoppingLists;
  socialImportEvaluation: typeof socialImportEvaluation;
  users: typeof users;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  rateLimiter: import("@convex-dev/rate-limiter/_generated/component.js").ComponentApi<"rateLimiter">;
};
