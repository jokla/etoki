/** Where a Bed's bars fall: in time with the Score, and with a first beat wherever the story turns. */
import { endingFrom, type Ending } from './ending.ts';
import { beginsAt, type BedPlan } from './plan.ts';

export interface BarLine {
  start: number;
  /** Seconds of one beat: nearly the Score's, a little shorter or longer where a stretch has to end on a beat. */
  beat: number;
  beats: number;
  section: string;
  /** Counted from where the section last began. */
  inSection: number;
}

/** A stretch of bars that ends where something new begins. */
export interface Stretch {
  start: number;
  end: number;
  beat: number;
  section: string;
  /** The Beat that it leads up to, when that is a reveal. */
  leadsTo?: { size: BedPlan['reveals'][number]['size']; section: string };
}

/** Closer together than this, in beats, two turns of the story are one for the music. */
const APART = 4;
/** What a last bar of so many beats costs, against being as much off the tempo: half a bar is usual, one beat or three limp. */
const ODD = { half: 0.006, limping: 0.035 };

/** How many beats fit best between two moments, so that little has to be played faster or slower. */
function beatsBetween(seconds: number, beat: number, perBar: number): number {
  const exact = seconds / beat;
  let best = { beats: Math.max(1, Math.round(exact)), cost: Infinity };
  for (let beats = Math.max(1, Math.floor(exact) - 1); beats <= Math.ceil(exact) + 1; beats++) {
    const over = beats % perBar;
    const cost = Math.abs(exact / beats - 1) + (over === 0 ? 0 : over * 2 === perBar ? ODD.half : ODD.limping);
    if (cost < best.cost) best = { beats, cost };
  }
  return best.beats;
}

/** `lead`: beats of the closing chords, which take over after the last bar. `sectionOf` gives the section for a mood. */
export function layBars(plan: BedPlan, { beat, perBar, lead, sectionOf }: { beat: number; perBar: number; lead: number; sectionOf: (mood: BedPlan['moods'][number]) => string }): { bars: BarLine[]; stretches: Stretch[]; ending: Ending } {
  const from = beginsAt(plan);
  // What changes later than this is heard in the closing chords.
  const until = plan.cadence - lead * beat;
  const sectionAt = (time: number) => sectionOf(plan.moods.find((m) => time < m.end) ?? plan.moods.at(-1)!);
  // A reveal turns on its first word. What else changes does so with its Beat.
  const turns: { at: number; section: string; reveal?: BedPlan['reveals'][number] }[] = [{ at: from, section: sectionAt(from + 0.05) }];
  const starts: { id?: string; at: number; reveal?: BedPlan['reveals'][number] }[] = [...plan.moods.map(({ id, start }) => ({ id, at: start })), ...plan.reveals.map((reveal) => ({ id: reveal.id, at: reveal.at, reveal })), { at: plan.last }];
  /** Whether the Beat that begins at `at` is a reveal. Then its first word is the only turn, also where that is its very start. */
  const reveals = ({ id, at }: { id?: string; at: number }) => plan.reveals.some((reveal) => (id === undefined ? reveal.at >= at : reveal.id === id));
  const wanted = starts
    .filter((turn) => turn.at > from && turn.at < until && (turn.reveal !== undefined || !reveals(turn)))
    .sort((a, b) => a.at - b.at || Number(a.id === undefined) - Number(b.id === undefined));
  for (const turn of wanted) {
    const last = turns.at(-1)!;
    const section = sectionAt(turn.at + 0.05);
    const { reveal } = turn;
    if (section === last.section && reveal === undefined && turn.id !== undefined) continue;
    if (turn.at - last.at < APART * beat) {
      // Too soon for bars of its own: what comes now begins where the last one did.
      last.section = section;
      continue;
    }
    turns.push({ at: turn.at, section, ...(reveal !== undefined ? { reveal } : {}) });
  }
  const ending = endingFrom(turns.at(-1)!.at, plan.cadence, { lead, beat, perBar });
  const bars: BarLine[] = [];
  const stretches: Stretch[] = [];
  let [playing, count] = ['', 0];
  turns.forEach(({ at, section, reveal }, i) => {
    const next = turns[i + 1];
    const total = next === undefined ? ending.beats : beatsBetween(next.at - at, beat, perBar);
    const pace = next === undefined ? ending.beat : (next.at - at) / total;
    const end = next?.at ?? at + total * pace;
    if (section !== playing || reveal !== undefined) count = 0;
    playing = section;
    for (let done = 0; done < total; done += perBar) bars.push({ start: at + done * pace, beat: pace, beats: Math.min(perBar, total - done), section, inSection: count++ });
    stretches.push({ start: at, end, beat: pace, section, ...(next?.reveal !== undefined ? { leadsTo: { size: next.reveal.size, section: next.section } } : {}) });
  });
  return { bars, stretches, ending };
}
