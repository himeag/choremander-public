import type { SupabaseClient } from "@supabase/supabase-js";
import type { MemberThemeId } from "@/lib/member-themes";

export type Household = {
  id: string;
  name: string;
};

export type MemberRole = "adult" | "kid";

export type Membership = {
  id: string;
  household_id: string;
  user_id: string;
  display_name: string;
  role: MemberRole;
  /** Curated avatar+palette pair (slice 8); null = the default look. */
  theme: MemberThemeId | null;
  household: Household;
};

/**
 * Returns the user's membership (row + embedded household), or null if they
 * have none. One household per user, so this returns a single record.
 */
export async function getMembershipForUser(
  supabase: SupabaseClient,
  userId: string,
): Promise<Membership | null> {
  const { data, error } = await supabase
    .from("household_members")
    .select(
      "id, household_id, user_id, display_name, role, theme, households (id, name)",
    )
    .eq("user_id", userId)
    .maybeSingle();

  if (error || !data) {
    return null;
  }

  const household = (data.households as unknown as Household) ?? null;
  if (!household) {
    return null;
  }

  return {
    id: data.id,
    household_id: data.household_id,
    user_id: data.user_id,
    display_name: data.display_name,
    role: data.role as MemberRole,
    theme: (data.theme as MemberThemeId | null) ?? null,
    household,
  };
}

/**
 * Returns the household the user belongs to, or null if they have none.
 */
export async function getHouseholdForUser(
  supabase: SupabaseClient,
  userId: string,
): Promise<Household | null> {
  const membership = await getMembershipForUser(supabase, userId);
  return membership?.household ?? null;
}

export const LUNCH_CATEGORIES = [
  "protein",
  "carb",
  "veggie",
  "fruit",
  "dessert",
] as const;

export type LunchCategory = (typeof LUNCH_CATEGORIES)[number];

export type LunchComponent = {
  id: string;
  household_id: string;
  category: LunchCategory;
  name: string;
  allergens: string[];
  active: boolean;
};

/**
 * Returns the caller's household's approved lunch components (RLS scopes the
 * read), ordered for display: category page order, then name.
 */
export async function getLunchComponents(
  supabase: SupabaseClient,
): Promise<LunchComponent[]> {
  const { data, error } = await supabase
    .from("lunch_components")
    .select("id, household_id, category, name, allergens, active")
    .order("name");

  if (error || !data) {
    return [];
  }

  return data as LunchComponent[];
}

export const WEEKDAYS = [
  "mon",
  "tue",
  "wed",
  "thu",
  "fri",
  "sat",
  "sun",
] as const;

export type Weekday = (typeof WEEKDAYS)[number];

export const REQUIRED_CATEGORIES: readonly LunchCategory[] = [
  "protein",
  "carb",
  "veggie",
  "fruit",
];

export type LunchStatus = "draft" | "ready" | "processed";

export type LunchItem = {
  id: string;
  category: LunchCategory;
  /** Null while the slot holds a pending suggestion (slice 10). */
  component_id: string | null;
  /** The approved component's name, or the suggested name while pending. */
  component_name: string;
  /** True while the slot is a kid's not-yet-approved suggestion. */
  pending?: boolean;
};

export type Lunch = {
  id: string;
  member_id: string;
  weekday: Weekday;
  status: LunchStatus;
  items: LunchItem[];
};

/** A lunch is complete when all four required categories are picked. */
export function isLunchComplete(items: Pick<LunchItem, "category">[]): boolean {
  const picked = new Set(items.map((i) => i.category));
  return REQUIRED_CATEGORIES.every((category) => picked.has(category));
}

export type DayStatus = "empty" | "progress" | "complete";

export type MemberDay = {
  weekday: Weekday;
  /** The market-pager status: complete = the four required categories. */
  status: DayStatus;
  /** The lunch row's own status, or null when no lunch exists yet. */
  lunchStatus: LunchStatus | null;
  /** Filled slots out of five (dessert included — the design's N/5). */
  filled: number;
  items: LunchItem[];
};

/**
 * One member's week, day by day — the week summary's and day tabs' single
 * source of truth (slice 12). Pass live lunches (`getActiveLunches`); a day
 * with no lunch row is `empty`. A processed (locked) day keeps its
 * completeness status — callers read `lunchStatus === "processed"` for the
 * lock treatment.
 */
export function summarizeMemberWeek(
  lunches: Lunch[],
  memberId: string,
): Record<Weekday, MemberDay> {
  const week = {} as Record<Weekday, MemberDay>;
  for (const weekday of WEEKDAYS) {
    const lunch = lunches.find(
      (l) => l.member_id === memberId && l.weekday === weekday,
    );
    const items = lunch?.items ?? [];
    week[weekday] = {
      weekday,
      status: !lunch
        ? "empty"
        : isLunchComplete(items)
          ? "complete"
          : items.length > 0
            ? "progress"
            : "empty",
      lunchStatus: lunch?.status ?? null,
      filled: items.length,
      items,
    };
  }
  return week;
}

type LunchRow = {
  id: string;
  member_id: string;
  weekday: Weekday;
  status: LunchStatus;
  lunch_items: {
    id: string;
    category: LunchCategory;
    component_id: string | null;
    suggestion_id: string | null;
    lunch_components: { name: string } | null;
    component_suggestions: { name: string } | null;
  }[];
};

/**
 * Returns the household's live (unarchived) lunches with their picks (RLS
 * scopes the read to the caller's household). Processed lunches stay in the
 * live set as the LOCKED week — kids pack from them each morning — until an
 * adult's Clear week archives them (week-lock slice); archived rows are
 * settled history and stay off every view.
 */
export async function getActiveLunches(
  supabase: SupabaseClient,
): Promise<Lunch[]> {
  const { data, error } = await supabase
    .from("lunches")
    .select(
      "id, member_id, weekday, status, lunch_items (id, category, component_id, suggestion_id, lunch_components (name), component_suggestions (name))",
    )
    .is("archived_at", null);

  if (error || !data) {
    return [];
  }

  return (data as unknown as LunchRow[]).map((row) => ({
    id: row.id,
    member_id: row.member_id,
    weekday: row.weekday,
    status: row.status,
    items: row.lunch_items.map((item) => ({
      id: item.id,
      category: item.category,
      component_id: item.component_id,
      component_name:
        item.lunch_components?.name ??
        item.component_suggestions?.name ??
        "(removed)",
      pending: item.suggestion_id !== null,
    })),
  }));
}

export type ProteinUsage = {
  componentId: string;
  name: string;
  /** How many unprocessed lunches carry this protein. */
  count: number;
  /** Distinct members who picked it (used to name the builder's nudge). */
  memberIds: string[];
};

/**
 * Aggregates the proteins in play across a set of lunches — the shared-protein
 * nudge's single source of truth (slice 7). Pass only unprocessed lunches
 * (e.g. `getActiveLunches`, which already excludes processed): processed
 * lunches are settled shopping history and must never sway the nudge. Sorted
 * most-used first, then by name.
 */
export function summarizeProteins(lunches: Lunch[]): ProteinUsage[] {
  const byComponent = new Map<
    string,
    { name: string; count: number; members: Set<string> }
  >();
  for (const lunch of lunches) {
    // Defensive: callers pass unprocessed lunches, but never count settled ones.
    if (lunch.status === "processed") continue;
    const protein = lunch.items.find((i) => i.category === "protein");
    // A pending suggestion isn't an approved component (component_id null) —
    // it can't badge, float, or count until an adult approves it.
    if (!protein || protein.component_id === null) continue;
    const entry = byComponent.get(protein.component_id) ?? {
      name: protein.component_name,
      count: 0,
      members: new Set<string>(),
    };
    entry.count += 1;
    entry.members.add(lunch.member_id);
    byComponent.set(protein.component_id, entry);
  }
  return [...byComponent.entries()]
    .map(([componentId, e]) => ({
      componentId,
      name: e.name,
      count: e.count,
      memberIds: [...e.members],
    }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

export const GROCERY_SOURCES = ["lunch", "meal", "adhoc"] as const;

export type GrocerySource = (typeof GROCERY_SOURCES)[number];

export type GroceryItem = {
  id: string;
  name: string;
  source: GrocerySource;
  checked: boolean;
  added_by: string | null;
};

/**
 * Returns the household's single grocery list id, creating the row on first
 * use (any member may — RLS checks the household). A concurrent first-create
 * loses the unique(household_id) race and re-reads, same as lunches'
 * first-pick. Null only if even the re-read fails.
 */
export async function getOrCreateGroceryListId(
  supabase: SupabaseClient,
  householdId: string,
): Promise<string | null> {
  const { data: existing, error: readError } = await supabase
    .from("grocery_lists")
    .select("id")
    .eq("household_id", householdId)
    .maybeSingle();
  if (readError) {
    return null;
  }
  if (existing) {
    return existing.id;
  }

  const { data: created, error: createError } = await supabase
    .from("grocery_lists")
    .insert({ household_id: householdId })
    .select("id")
    .single();
  if (!createError && created) {
    return created.id;
  }

  const { data: raced } = await supabase
    .from("grocery_lists")
    .select("id")
    .eq("household_id", householdId)
    .maybeSingle();
  return raced?.id ?? null;
}

/**
 * The active (unarchived) items on a list, oldest first — RLS scopes the
 * read to the caller's household.
 */
export async function getActiveGroceryItems(
  supabase: SupabaseClient,
  listId: string,
): Promise<GroceryItem[]> {
  const { data, error } = await supabase
    .from("grocery_items")
    .select("id, name, source, checked, added_by")
    .eq("list_id", listId)
    .is("archived_at", null)
    .order("created_at");

  if (error || !data) {
    return [];
  }

  return data as GroceryItem[];
}

export type PantryItem = {
  id: string;
  name: string;
};

/**
 * The household's pantry staples (RLS scopes the read), alphabetical. Empty
 * until an adult adds to it — there are no shipped defaults.
 */
export async function getPantryItems(
  supabase: SupabaseClient,
): Promise<PantryItem[]> {
  const { data, error } = await supabase
    .from("pantry_items")
    .select("id, name")
    .order("name");

  if (error || !data) {
    return [];
  }

  return data as PantryItem[];
}

export type PreferenceKind = "like" | "dislike";

export type MemberPreference = {
  id: string;
  kind: PreferenceKind;
  food: string;
};

/**
 * A member's recorded food likes/dislikes (RLS scopes the read to the
 * caller's household), oldest first.
 */
export async function getMemberPreferences(
  supabase: SupabaseClient,
  memberId: string,
): Promise<MemberPreference[]> {
  const { data, error } = await supabase
    .from("member_preferences")
    .select("id, kind, food")
    .eq("member_id", memberId)
    .order("created_at", { ascending: true });

  if (error || !data) {
    return [];
  }

  return data as MemberPreference[];
}

export type MealStatus = "draft" | "ready" | "processed";

export type Meal = {
  id: string;
  name: string;
  status: MealStatus;
  created_by: string;
};

/**
 * The household's meals (RLS scopes the read), unprocessed first then by
 * age — the planner is a list, not a schedule (no dates anywhere).
 */
export async function getMeals(supabase: SupabaseClient): Promise<Meal[]> {
  const { data, error } = await supabase
    .from("meals")
    .select("id, name, status, created_by")
    .order("created_at", { ascending: true });

  if (error || !data) {
    return [];
  }

  const meals = data as Meal[];
  return [
    ...meals.filter((m) => m.status !== "processed"),
    ...meals.filter((m) => m.status === "processed"),
  ];
}

export type MealFeedbackKind = "rating" | "veto" | "suggestion";

export type MealFeedbackRow = {
  id: string;
  meal_id: string | null;
  member_id: string;
  kind: MealFeedbackKind;
  value: string | null;
};

/** All feedback rows in the household (RLS scopes the read), oldest first. */
export async function getMealFeedback(
  supabase: SupabaseClient,
): Promise<MealFeedbackRow[]> {
  const { data, error } = await supabase
    .from("meal_feedback")
    .select("id, meal_id, member_id, kind, value")
    .order("created_at", { ascending: true });

  if (error || !data) {
    return [];
  }

  return data as MealFeedbackRow[];
}

/**
 * How many plans (lunches + meals) are ready to review — the adult shell's
 * badge and the home nudge share this count. Head counts only; RLS scopes
 * both to the caller's household.
 */
export async function countReadyPlans(
  supabase: SupabaseClient,
): Promise<number> {
  const [{ count: readyLunches }, { count: readyMeals }] = await Promise.all([
    supabase
      .from("lunches")
      .select("id", { count: "exact", head: true })
      .eq("status", "ready"),
    supabase
      .from("meals")
      .select("id", { count: "exact", head: true })
      .eq("status", "ready"),
  ]);
  return (readyLunches ?? 0) + (readyMeals ?? 0);
}

export type HouseholdMember = {
  id: string;
  display_name: string;
  role: MemberRole;
  /** Curated avatar+palette pair (slice 8); null = the default look. */
  theme: MemberThemeId | null;
};

/** All members of the caller's household (RLS scopes the read). */
export async function getHouseholdMembers(
  supabase: SupabaseClient,
): Promise<HouseholdMember[]> {
  const { data, error } = await supabase
    .from("household_members")
    .select("id, display_name, role, theme")
    .order("created_at");

  if (error || !data) {
    return [];
  }

  return data as HouseholdMember[];
}
