// One ordered list belongs to a single routine or workout. Old offline rows
// can omit both nullable columns.
export interface SupersetEntry {
  id: string;
  rank: number;
  exercise_id: string;
  superset_id?: string | null;
  superset_rest?: boolean | null;
}

export function exerciseBlocks<T extends SupersetEntry>(rows: T[]): T[][] {
  const blocks: T[][] = [];
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const group = row.superset_id && groups.get(row.superset_id);
    if (group) group.push(row);
    else {
      const block = [row];
      blocks.push(block);
      if (row.superset_id) groups.set(row.superset_id, block);
    }
  }
  return blocks;
}

// A null preference follows the first exercise. An explicit choice follows
// that exercise through reorders. Off is stored on every member.
export function restMember<T extends SupersetEntry>(members: T[]) {
  return (
    members.find((row) => row.superset_rest === true) ??
    members.find((row) => row.superset_rest !== false)
  );
}

function applyOrder<T extends SupersetEntry>(rows: T[], ordered: T[]) {
  if (rows.every((row, index) => row === ordered[index])) return;
  rows.splice(0, rows.length, ...ordered);
  rows.forEach((row, i) => {
    row.rank = i + 1;
  });
}

export function moveExerciseBlock<T extends SupersetEntry>(
  rows: T[],
  id: string,
  targetId: string,
) {
  const blocks = exerciseBlocks(rows);
  const from = blocks.findIndex((block) => block.some((row) => row.id === id));
  const to = blocks.findIndex((block) =>
    block.some((row) => row.id === targetId),
  );
  if (from < 0 || to < 0 || from === to) return;
  blocks.splice(to, 0, blocks.splice(from, 1)[0]);
  applyOrder(rows, blocks.flat());
}

export function ungroup(members: SupersetEntry[]) {
  for (const row of members) {
    row.superset_id = null;
    row.superset_rest = null;
  }
}

export interface SupersetMember {
  id: string;
  exercise_id: string;
  fromLibrary?: boolean;
}
export type SupersetEdit = {
  members: SupersetMember[];
  restAfter: string | null;
} | null;

// Both editors apply the whole change together, including new library entries.
export function applySupersetEdit<T extends SupersetEntry>(
  rows: T[],
  original: T[],
  edit: SupersetEdit,
  add: (member: SupersetMember) => T,
) {
  const blocks = exerciseBlocks(rows);
  const index = blocks.findIndex((block) =>
    block.some((row) => row.id === original[0].id),
  );
  const current = blocks[index];
  if (
    !current ||
    current.length !== original.length ||
    current.some(
      (row, i) =>
        row.id !== original[i].id ||
        (row.superset_id ?? null) !== (original[i].superset_id ?? null) ||
        (row.superset_rest ?? null) !== (original[i].superset_rest ?? null),
    )
  )
    throw Error(
      "This superset changed. Reopen it to edit the current exercises.",
    );
  if (!edit) {
    ungroup(current);
    return;
  }

  const { members, restAfter } = edit;
  const selected = new Set(members.map((member) => member.id));
  if (
    selected.size < 2 ||
    selected.size !== members.length ||
    (restAfter !== null && restAfter !== "first" && !selected.has(restAfter))
  )
    throw Error("Choose at least two exercises and a valid rest setting.");

  // A partner may already have recorded sets, so keep the original row and ID.
  const available = new Map(
    blocks
      .filter((block) => block === current || block.length === 1)
      .flat()
      .map((row) => [row.id, row]),
  );
  const entries = members.map((member) => {
    if (member.fromLibrary) {
      const row = add(member);
      row.rank = (rows.at(-1)?.rank ?? 0) + 1;
      rows.push(row);
      return row;
    }
    const row = available.get(member.id);
    if (!row)
      throw Error("An exercise is no longer available for this superset.");
    return row;
  });
  const groupId =
    current.length > 1 ? current[0].superset_id : crypto.randomUUID();
  const removed = current.filter((row) => !selected.has(row.id));
  ungroup(removed);
  for (const row of entries) {
    row.superset_id = groupId;
    row.superset_rest =
      restAfter === null ? false : row.id === restAfter ? true : null;
  }
  const order = blocks.flatMap((block, i) =>
    i === index
      ? [...entries, ...removed]
      : block.filter((row) => !selected.has(row.id)),
  );
  applyOrder(rows, order);
}
