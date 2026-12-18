import { useState } from "react";
import {
  type ComboSuperset,
  comboEntry,
  comboMembers,
  customizeSuperset,
} from "../data/combo-supersets";
import { type Entry, entries, type RoutinePart } from "../data/model";
import { exerciseBlocks, restMember } from "../data/supersets";
import { SupersetEditor } from "./SupersetEditor";
import { useUI } from "./shared";

export function ComboExercises({
  part,
  position,
  customizations,
  onChange,
}: {
  part: RoutinePart;
  position: number;
  customizations: Record<string, ComboSuperset | null>;
  onChange: (id: string, custom: ComboSuperset | null) => void;
}) {
  const { s } = useUI();
  const { exercises, routines } = s.data;
  const [editing, setEditing] = useState<{
    entry: Entry;
    source: Entry;
    members: Entry[];
  } | null>(null);
  const routine = routines[part.routine_id];
  if (!routine) return null;
  const blocks = exerciseBlocks(entries(s.data, part.routine_id));
  return (
    <details className="combo-exercises" open>
      <summary>
        {position}. {routine.name}
      </summary>
      {!blocks.length && <small>No exercises yet</small>}
      {blocks.map((block) => {
        const entry = block[0];
        const source = comboEntry(part, entry);
        const custom = customizations[source.id];
        const inherited = block.length > 1;
        const members = inherited
          ? block
          : custom
            ? comboMembers(source, custom)
            : [source];
        const rest = restMember(
          members.filter((m) => !exercises[m.exercise_id].archived),
        );
        return (
          <fieldset
            className="combo-block"
            key={entry.id}
            aria-label={block
              .map((e) => exercises[e.exercise_id].name)
              .join(" + ")}
          >
            <div className="flex-grow">
              {members.map((m) => {
                const exercise = exercises[m.exercise_id];
                const added = !inherited && m.id !== source.id;
                return (
                  <div
                    key={m.id}
                    className={added ? "combo-partner" : undefined}
                  >
                    {added && "+ "}
                    {exercise.name}
                    {added && exercise.pt_weekdays != null && (
                      <span className="pt-label">PT</span>
                    )}
                    {exercise.archived && <small>Archived</small>}
                  </div>
                );
              })}
              {inherited && <small>Superset from {routine.name}</small>}
              {members.length > 1 && (
                <small>
                  {rest
                    ? `Rest after ${exercises[rest.exercise_id].name}`
                    : "Rest off"}
                </small>
              )}
            </div>
            {inherited ? (
              block.map((e) => {
                const saved = customizations[comboEntry(part, e).id];
                return (
                  saved && (
                    <div className="combo-warning" key={e.id}>
                      <small>
                        {exercises[e.exercise_id].name} is now in a linked
                        superset. Paused partners ·{" "}
                        {saved.partner_ids
                          .map((id) => exercises[id].name)
                          .join(" + ")}
                      </small>
                      <button
                        type="button"
                        className="text-link"
                        onClick={() => onChange(saved.id, null)}
                      >
                        Reset
                      </button>
                    </div>
                  )
                );
              })
            ) : (
              <div className="combo-actions">
                {!exercises[entry.exercise_id].archived && (
                  <button
                    type="button"
                    className="text-link"
                    onClick={() => setEditing({ entry, source, members })}
                  >
                    {custom ? "Edit superset" : "Create superset"}
                  </button>
                )}
                {custom && (
                  <button
                    type="button"
                    className="text-link"
                    onClick={() => onChange(source.id, null)}
                  >
                    Reset
                  </button>
                )}
              </div>
            )}
          </fieldset>
        );
      })}
      {editing && (
        <SupersetEditor
          initial={editing.members}
          rows={[]}
          source={{ inheritedId: editing.source.id, routineName: routine.name }}
          onClose={() => setEditing(null)}
          onSave={(edit) => {
            if (!s.data.routine_entries[editing.entry.id])
              throw Error("The linked exercise was removed.");
            onChange(
              editing.source.id,
              edit && customizeSuperset(part, editing.entry, edit),
            );
            return true;
          }}
        />
      )}
    </details>
  );
}
