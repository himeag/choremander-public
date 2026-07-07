"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { uuidish } from "@/lib/actions/validation";
import { createClient } from "@/lib/supabase/server";
import {
  getOrCreateGroceryListId,
  type GroceryItem,
} from "@/lib/supabase/queries";

// Every write goes through the calling user's client, so RLS is the
// enforcement layer: own household only, ad-hoc adds as yourself, active
// items only, archiving adult-only. No revalidatePath anywhere here — these
// are high-frequency actions behind an optimistic client (see
// docs/optimistic-writes.md rule 5), and realtime keeps other clients fresh.

export type AddGroceryItemResult = { error: string } | { item: GroceryItem };

const addSchema = z.object({
  name: z.string().transform((s) => s.trim()).pipe(z.string().min(1).max(80)),
});

/**
 * Adds an ad-hoc item to the household's list (creating the list on first
 * use), as the calling member. Returns the persisted row so the optimistic
 * client can reconcile its temp id.
 */
export async function addGroceryItemAction(input: {
  name: string;
}): Promise<AddGroceryItemResult> {
  const parsed = addSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Give the item a name (up to 80 characters)." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    redirect("/login");
  }

  // A failed read is not "not found" — surface it; the client retries once.
  const { data: membership, error: memberError } = await supabase
    .from("household_members")
    .select("id, household_id")
    .eq("user_id", user.id)
    .maybeSingle();
  if (memberError) {
    return { error: "Hiccup while saving — try that again?" };
  }
  if (!membership) {
    return { error: "You need a household to shop for." };
  }

  const listId = await getOrCreateGroceryListId(
    supabase,
    membership.household_id,
  );
  if (!listId) {
    return { error: "Hiccup while saving — try that again?" };
  }

  const { data: item, error: insertError } = await supabase
    .from("grocery_items")
    .insert({
      list_id: listId,
      name: parsed.data.name,
      added_by: membership.id,
    })
    .select("id, name, source, checked, added_by")
    .single();

  if (insertError || !item) {
    return { error: "Couldn't add that to the list. Try again?" };
  }

  return { item: item as GroceryItem };
}

export type GroceryWriteResult = { error: string } | { ok: true };

/**
 * Checks or unchecks one item — last-write-wins per row. RLS restricts the
 * write to active items on the caller's household's list; zero rows matched
 * means the item is gone or archived, which the client should hear about.
 */
export async function setGroceryItemCheckedAction(input: {
  itemId: string;
  checked: boolean;
}): Promise<GroceryWriteResult> {
  const parsed = z
    .object({ itemId: uuidish, checked: z.boolean() })
    .safeParse(input);
  if (!parsed.success) {
    return { error: "That didn't make sense — try again." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    redirect("/login");
  }

  const { data, error } = await supabase
    .from("grocery_items")
    .update({ checked: parsed.data.checked })
    .eq("id", parsed.data.itemId)
    .select("id");

  if (error || !data || data.length === 0) {
    return { error: "Couldn't update that item. Try again?" };
  }

  return { ok: true };
}

export type ClearCheckedResult = { error: string } | { cleared: number };

/**
 * Archives every checked item on the list ("got it" → off the list, retained
 * in data). Adult-only — RLS rejects a kid's attempt even if the UI were
 * bypassed.
 */
export async function clearCheckedGroceryItemsAction(input: {
  listId: string;
}): Promise<ClearCheckedResult> {
  const parsed = z.object({ listId: uuidish }).safeParse(input);
  if (!parsed.success) {
    return { error: "That didn't make sense — try again." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    redirect("/login");
  }

  const { data, error } = await supabase
    .from("grocery_items")
    .update({ archived_at: new Date().toISOString() })
    .eq("list_id", parsed.data.listId)
    .eq("checked", true)
    .is("archived_at", null)
    .select("id");

  if (error) {
    return { error: "Couldn't clear those. Try again?" };
  }

  return { cleared: data?.length ?? 0 };
}
