import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { type MachineOption, machineName, machinesFor } from "../data/machines";
import { getSection, ids, type Occurrence, selectMachine } from "../data/model";
import { useUI } from "./shared";

export function MachineEditor({
  options,
  onChange,
}: {
  options: MachineOption[];
  onChange: (options: MachineOption[]) => void;
}) {
  return (
    <fieldset className="tracking-field machine-editor">
      <legend>Machines</legend>
      <small>Each machine keeps its own set history.</small>
      {options.map((m, i) => (
        <div className="split" key={m.id}>
          <input
            className="flex-grow"
            aria-label={`Machine ${i + 1}`}
            placeholder="Machine name"
            required
            value={m.name}
            onChange={(event) => {
              const name = event.target.value;
              onChange(
                options.map((option) =>
                  option.id === m.id ? { ...m, name } : option,
                ),
              );
            }}
          />
          <button
            type="button"
            className="icon"
            aria-label={`Remove machine ${i + 1}`}
            onClick={() =>
              onChange(options.filter((option) => option.id !== m.id))
            }
          >
            <Trash2 />
          </button>
        </div>
      ))}
      <button
        type="button"
        className="text-link"
        onClick={() => onChange([...options, { id: ids(), name: "" }])}
      >
        <Plus /> Add machine
      </button>
    </fieldset>
  );
}

export function MachineSegments({
  options,
  selected,
  label,
  onSelect,
}: {
  options: (string | null)[];
  selected: string | null;
  label: string;
  onSelect: (id: string | null) => void;
}) {
  const { s } = useUI();
  if (!options.length) return null;
  return (
    <fieldset className="seg machine-options" aria-label={label}>
      {options.map((id) => (
        <button
          type="button"
          key={id ?? ""}
          aria-pressed={id === selected}
          onClick={() => onSelect(id)}
        >
          {machineName(s.data, id)}
        </button>
      ))}
    </fieldset>
  );
}

export function useMachinePicker() {
  const { s, run } = useUI();
  // A draft must never accept input for the old machine while IndexedDB
  // is still loading the newly selected machine's rows.
  const [switching, setSwitching] = useState(false);
  const picker = (o: Occurrence) => (
    <MachineSegments
      label={`Machine for ${s.data.exercises[o.exercise_id].name}`}
      options={machinesFor(s.data, o.exercise_id).map((m) => m.id)}
      selected={getSection(s, o.id).machineId}
      onSelect={async (id) => {
        if (switching || getSection(s, o.id).machineId === id) return;
        setSwitching(true);
        await run((f) => selectMachine(f, o, id), false);
        setSwitching(false);
      }}
    />
  );
  return { picker, switching };
}
