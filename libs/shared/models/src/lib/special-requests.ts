/** Special requests on a dish ("No onions"), kept in the order line's `notes`. */

/** Longest free text a person can type with a dish. The backend allows 500 in all. */
export const MAX_REQUEST_TEXT = 200;

export interface RequestChoice {
  readonly label: string;
  /** Choices in one group contradict each other, so only one can be picked. */
  readonly group?: string;
}

const FOOD_CHOICES: readonly RequestChoice[] = [
  { label: 'No onions' },
  { label: 'No pepper', group: 'pepper' },
  { label: 'Less pepper', group: 'pepper' },
  { label: 'Extra pepper', group: 'pepper' },
  { label: 'No sauce', group: 'sauce' },
  { label: 'Extra sauce', group: 'sauce' },
  { label: 'Less salt' },
];

const DRINK_CHOICES: readonly RequestChoice[] = [
  { label: 'Very cold', group: 'cold' },
  { label: 'Not cold', group: 'cold' },
  { label: 'No ice' },
  { label: 'No sugar' },
];

const PACK_CHOICE: RequestChoice = { label: 'Pack to go' };

const DRINK_CATEGORY =
  /\b(drinks?|beverages?|juices?|smoothies?|wines?|beers?|water|cocktails?|mocktails?|spirits?|teas?|coffees?|sodas?|shakes?|milkshakes?)\b/i;

export function requestChoices(category?: string | null, canPack = false): readonly RequestChoice[] {
  const choices = DRINK_CATEGORY.test(category ?? '') ? DRINK_CHOICES : FOOD_CHOICES;
  return canPack ? [...choices, PACK_CHOICE] : choices;
}

/** Split saved notes back into tapped choices and typed text. */
export function parseRequest(notes: string | undefined, choices: readonly RequestChoice[]) {
  const picked: string[] = [];
  const typed: string[] = [];
  for (const part of (notes ?? '').split(', ')) {
    if (choices.some((c) => c.label === part)) picked.push(part);
    else if (part) typed.push(part);
  }
  return { picked, text: typed.join(', ') };
}

export function buildRequest(
  picked: readonly string[],
  text: string,
  choices: readonly RequestChoice[],
): string {
  const labels = choices.map((c) => c.label).filter((label) => picked.includes(label));
  return [...labels, text.replace(/\s+/g, ' ').trim()].filter(Boolean).join(', ');
}

/** Tap a choice on or off. Turning one on turns off its opposite. */
export function toggleRequest(
  picked: readonly string[],
  choice: RequestChoice,
  choices: readonly RequestChoice[],
): string[] {
  if (picked.includes(choice.label)) return picked.filter((label) => label !== choice.label);
  const opposites = choice.group
    ? choices.filter((c) => c.group === choice.group).map((c) => c.label)
    : [];
  return [...picked.filter((label) => !opposites.includes(label)), choice.label];
}

/* ── Order lines ───────────────────────────────────────────────────────────
   One dish can sit on several lines: two plates plain and one without onions. */

export interface DishLine {
  lineId: string;
  qty: number;
  notes?: string;
}

type DishKey<T> = (line: T) => string;

const isPlain = (line: DishLine) => !line.notes;

let lineCount = 0;
export function newLineId(): string {
  return `${Date.now().toString(36)}-${(lineCount++).toString(36)}`;
}

/** The other line of the same dish with no request, which plates move to and from. */
function plainSibling<T extends DishLine>(lines: readonly T[], line: T, dish: DishKey<T>) {
  return lines.find((l) => l.lineId !== line.lineId && isPlain(l) && dish(l) === dish(line));
}

/** Most plates this line's request could cover. */
export function platesAvailable<T extends DishLine>(
  lines: readonly T[],
  line: T,
  dish: DishKey<T>,
): number {
  return line.qty + (plainSibling(lines, line, dish)?.qty ?? 0);
}

export function setLineNotes<T extends DishLine>(lines: readonly T[], lineId: string, notes: string): T[] {
  return lines.map((l) => (l.lineId === lineId ? { ...l, notes: notes || undefined } : l));
}

/** Make the request cover `plates` plates. The rest stay on the order as plain. */
export function setRequestPlates<T extends DishLine>(
  lines: readonly T[],
  lineId: string,
  plates: number,
  dish: DishKey<T>,
): T[] {
  const line = lines.find((l) => l.lineId === lineId);
  if (!line) return [...lines];
  const total = platesAvailable(lines, line, dish);
  const qty = Math.max(1, Math.min(total, plates));
  const rest = total - qty;
  const sibling = plainSibling(lines, line, dish);
  return lines.flatMap((l) => {
    if (l.lineId === lineId) {
      const own = { ...l, qty };
      return rest > 0 && !sibling
        ? [own, { ...l, lineId: newLineId(), qty: rest, notes: undefined }]
        : [own];
    }
    if (sibling && l.lineId === sibling.lineId) return rest > 0 ? [{ ...l, qty: rest }] : [];
    return [l];
  });
}

/** Join lines of the same dish with the same request. */
export function joinSameLines<T extends DishLine>(
  lines: readonly T[],
  dish: DishKey<T>,
  maxQty = Infinity,
): T[] {
  const joined: T[] = [];
  for (const line of lines) {
    const same = joined.findIndex(
      (l) =>
        dish(l) === dish(line) &&
        (l.notes ?? '') === (line.notes ?? '') &&
        l.qty + line.qty <= maxQty,
    );
    if (same === -1) joined.push(line);
    else joined[same] = { ...joined[same], qty: joined[same].qty + line.qty };
  }
  return joined;
}

/** Guests type these notes, so make them safe before they go into an HTML string. */
export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}
