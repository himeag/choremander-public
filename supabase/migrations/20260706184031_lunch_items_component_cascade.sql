-- lunch_items.component_id → ON DELETE CASCADE.
--
-- The original FK had no delete action, which made household deletion
-- order-dependent: deleting a household cascades to lunch_components AND to
-- lunches→lunch_items, and when the components' cascade ran first it tripped
-- this FK on the items still referencing them. Nothing client-facing changes:
-- lunch_components has no DELETE policy (curation deactivates, never deletes),
-- so component rows are only ever deleted by service-role/admin operations —
-- where a pick of a deleted component is meaningless and should go with it.

alter table public.lunch_items
  drop constraint if exists lunch_items_component_id_fkey;

alter table public.lunch_items
  add constraint lunch_items_component_id_fkey
    foreign key (component_id) references public.lunch_components (id)
    on delete cascade;
