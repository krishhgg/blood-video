// Which of the sounds in the tree are heard in a frame.
import type { SoundRecord } from "./wire.ts";

/** What a sound element holds until the frame is complete. */
export interface Heard {
  record: SoundRecord;
  /** Sounds with the same key are heard once. */
  key: string;
  /** Recorded: of two equal sounds, Html5Audio plays the first, and Audio of @remotion/media the last. */
  keepsLast: boolean;
}

/** The records of a frame, in the order of the tree, without the second of two equal sounds. */
export function soundsHeard(all: readonly Heard[]): SoundRecord[] {
  const kept: Heard[] = [];
  for (const one of all) {
    const known = kept.findIndex(({ key }) => key === one.key);
    if (known !== -1 && !one.keepsLast) continue;
    if (known !== -1) kept.splice(known, 1);
    kept.push(one);
  }
  return kept.map(({ record }) => record);
}
