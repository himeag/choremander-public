"use client";

import { useActionState } from "react";
import {
  Drumstick,
  Wheat,
  Carrot,
  Apple,
  Cookie,
  type LucideIcon,
} from "lucide-react";
import {
  addLunchComponentAction,
  toggleLunchComponentAction,
  type LunchComponentState,
} from "@/lib/actions/lunch-components";
import type { LunchCategory, LunchComponent } from "@/lib/supabase/queries";

// The same icons the kid builder will use for its category steps (slice 3),
// so adults recognize what kids see.
const CATEGORY_ICONS: Record<LunchCategory, LucideIcon> = {
  protein: Drumstick,
  carb: Wheat,
  veggie: Carrot,
  fruit: Apple,
  dessert: Cookie,
};

const inputClassName =
  "w-full rounded-lg border border-card-border bg-card-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent-primary";

export function CategorySection({
  category,
  label,
  components,
  canEdit,
}: {
  category: LunchCategory;
  label: string;
  components: LunchComponent[];
  canEdit: boolean;
}) {
  const Icon = CATEGORY_ICONS[category];

  return (
    <section
      data-testid={`lists-section-${category}`}
      className="rounded-xl border border-card-border bg-card-background p-5 shadow-card"
    >
      <h2 className="mb-4 flex items-center gap-2 text-sm font-semibold text-foreground">
        <Icon className="h-4 w-4 text-accent-primary" />
        {label}
        {category === "dessert" && (
          <span className="font-normal text-foreground-muted">(optional)</span>
        )}
      </h2>

      <ul className="divide-y divide-card-border">
        {components.map((component) => (
          <ComponentRow
            key={component.id}
            component={component}
            canEdit={canEdit}
          />
        ))}
      </ul>

      {canEdit && <AddComponentForm category={category} />}
    </section>
  );
}

function ComponentRow({
  component,
  canEdit,
}: {
  component: LunchComponent;
  canEdit: boolean;
}) {
  const [state, formAction, pending] = useActionState<
    LunchComponentState,
    FormData
  >(toggleLunchComponentAction, undefined);

  return (
    <li
      data-testid={`lists-row-${component.id}`}
      className="flex items-center justify-between gap-3 py-2.5"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={
            component.active
              ? "text-sm text-foreground"
              : "text-sm text-foreground-muted line-through"
          }
        >
          {component.name}
        </span>
        {component.allergens.length > 0 && (
          <span
            data-testid={`lists-allergen-tags-${component.id}`}
            className="flex gap-1"
          >
            {component.allergens.map((allergen) => (
              <span
                key={allergen}
                className="rounded-full border border-card-border px-2 py-0.5 text-xs text-foreground-muted"
              >
                {allergen}
              </span>
            ))}
          </span>
        )}
        {state?.error && (
          <span role="alert" className="text-xs text-red-500">
            {state.error}
          </span>
        )}
      </div>

      {canEdit && (
        <form action={formAction}>
          <input type="hidden" name="componentId" value={component.id} />
          <input
            type="hidden"
            name="active"
            value={component.active ? "false" : "true"}
          />
          <button
            type="submit"
            disabled={pending}
            aria-pressed={component.active}
            aria-label={
              component.active
                ? `Deactivate ${component.name}`
                : `Activate ${component.name}`
            }
            data-testid={`lists-active-toggle-${component.id}`}
            className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors disabled:opacity-50 ${
              component.active
                ? "bg-accent-primary text-background"
                : "border border-card-border text-foreground-muted"
            }`}
          >
            {component.active ? "Active" : "Off"}
          </button>
        </form>
      )}
    </li>
  );
}

function AddComponentForm({ category }: { category: LunchCategory }) {
  const [state, formAction, pending] = useActionState<
    LunchComponentState,
    FormData
  >(addLunchComponentAction, undefined);

  return (
    <form
      action={formAction}
      data-testid={`lists-add-${category}`}
      className="mt-4 space-y-2 border-t border-card-border pt-4"
    >
      <input type="hidden" name="category" value={category} />
      <div className="flex gap-2">
        <input
          name="name"
          type="text"
          required
          maxLength={80}
          placeholder="Add an option…"
          data-testid={`lists-add-name-${category}`}
          className={inputClassName}
        />
        <input
          name="allergens"
          type="text"
          placeholder="Allergens (comma-separated)"
          data-testid={`lists-add-allergens-${category}`}
          className={inputClassName}
        />
        <button
          type="submit"
          disabled={pending}
          data-testid={`lists-add-submit-${category}`}
          className="shrink-0 rounded-lg bg-accent-primary px-4 py-2 text-sm font-semibold text-background transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {pending ? "Adding…" : "Add"}
        </button>
      </div>
      {state?.error && (
        <p role="alert" data-testid="lists-error" className="text-sm text-red-500">
          {state.error}
        </p>
      )}
    </form>
  );
}
