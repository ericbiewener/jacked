import { v5 } from "uuid";
import type { Entity, Entry, Journal, RoutinePart } from "./model";
import { exerciseBlocks, type SupersetEdit, ungroup } from "./supersets";

export type ComboSuperset = Entity<"combo_supersets">;

// A link gives even repeated copies of the same routine distinct identities.
// Its resolved entry ID doubles as the key for a single atomic customization.
export function comboEntry(part: RoutinePart, entry: Entry): Entry {
  return {
    ...entry,
    id: v5(entry.id, part.id),
    superset_id: entry.superset_id ? v5(entry.superset_id, part.id) : null,
  };
}

export function customizeSuperset(
  part: RoutinePart,
  entry: Entry,
  { members, restAfter }: NonNullable<SupersetEdit>,
): ComboSuperset {
  const id = v5(entry.id, part.id);
  const source = members.findIndex((m) => m.id === id);
  const rest =
    restAfter === null
      ? null
      : restAfter === "first"
        ? 0
        : members.findIndex((m) => m.id === restAfter);
  if (
    source < 0 ||
    members.length < 2 ||
    new Set(members.map((m) => m.id)).size !== members.length ||
    (rest !== null && rest < 0)
  )
    throw Error(
      "Keep the linked exercise and choose a partner and rest setting.",
    );
  return {
    id,
    part_id: part.id,
    entry_id: entry.id,
    source_index: source,
    partner_ids: members.filter((m) => m.id !== id).map((m) => m.exercise_id),
    rest_index: rest,
  };
}

// Keep the source reference even when the user places a partner first.
// Identical library exercises still get distinct occurrences and set histories.
export function comboMembers(source: Entry, custom: ComboSuperset): Entry[] {
  const members: Entry[] = custom.partner_ids.map((exercise_id, i) => ({
    ...source,
    id: v5(`partner-${i}`, custom.id),
    exercise_id,
    default_sets: null,
  }));
  members.splice(custom.source_index, 0, source);
  const group = v5("superset", custom.id);
  return members.map((m, i) => ({
    ...m,
    superset_id: group,
    superset_rest:
      custom.rest_index === null
        ? false
        : custom.rest_index !== 0 && custom.rest_index === i
          ? true
          : null,
  }));
}

export function comboPartBlocks(
  d: Journal,
  part: RoutinePart,
  entries: Entry[],
) {
  const active = (e: Entry) => !d.exercises[e.exercise_id].archived;
  return exerciseBlocks(entries).flatMap((block) => {
    const inherited = block.map((entry) => comboEntry(part, entry));
    const source = inherited[0];
    const custom = d.combo_supersets[source.id];
    // A new foundational group takes precedence over a standalone customization.
    // Archiving the source hides its partners too, without erasing the pairing.
    const rows =
      custom && block.length === 1 && active(source)
        ? comboMembers(source, custom)
        : inherited;
    const visible = rows.filter(active);
    if (visible.length === 1) ungroup(visible);
    return visible.length ? [visible] : [];
  });
}

export function hasComboSource(d: Journal, custom: ComboSuperset) {
  const part = d.routine_parts[custom.part_id];
  return (
    !!part && d.routine_entries[custom.entry_id]?.routine_id === part.routine_id
  );
}

// Mirror both database cascades before an offline journal is used or synced.
export function pruneComboSupersets(d: Journal) {
  for (const custom of Object.values(d.combo_supersets))
    if (!hasComboSource(d, custom)) delete d.combo_supersets[custom.id];
}
