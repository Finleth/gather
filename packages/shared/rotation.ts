export const rotationWindowDays = 90;
const day = 86_400_000;

type Member = { id: string; frequency: number };
type Candidate = Member & { sameDay: number; lastTeamDate?: string };
type Turn = { date: number; assigned: Set<string>; shares: Map<string, number> };

// Distribute filled places by frequency. No one can take two places in one segment.
function shares(members: Member[], places: number) {
  const result = new Map<string, number>();
  let weight = members.reduce((sum, member) => sum + member.frequency, 0);
  for (const { id, frequency } of [...members].sort((a, b) => b.frequency - a.frequency)) {
    const share = Math.min(1, places * frequency / weight);
    result.set(id, share);
    places -= share;
    weight -= frequency;
  }
  return result;
}

// One instance per generation. Use church calendar dates so DST never changes a week's length.
export class SegmentRotation {
  private readonly history = new Map<string, Turn[]>();

  record(segment: string, date: string, eligible: Member[], assignedIds: string[]) {
    const assigned = new Set(assignedIds);
    const filled = eligible.filter(member => assigned.has(member.id)).length;
    if (!filled) return;
    const turns = this.history.get(segment) ?? [];
    turns.push({ date: Date.parse(date), assigned, shares: shares(eligible, filled) });
    this.history.set(segment, turns);
  }

  rank<T extends Candidate>(segment: string, date: string, candidates: T[], places: number): T[] {
    if (candidates.length <= 1) return candidates;
    const today = Date.parse(date);
    const recent = (this.history.get(segment) ?? []).filter(turn => turn.date < today && today - turn.date <= rotationWindowDays * day);
    const current = shares(candidates, places);
    const ordered = [...candidates].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    const week = Math.floor(today / (7 * day));
    const weekOfYear = Math.floor((today - Date.parse(date.slice(0, 4) + '-01-01')) / (7 * day));
    const ranked = ordered.map((candidate, index) => {
      const { id, sameDay, lastTeamDate } = candidate;
      let balance = 0;
      let repeat = false;
      for (const turn of recent) {
        const age = (today - turn.date) / day;
        const served = turn.assigned.has(id);
        if (served && age <= 7) repeat = true;
        const share = turn.shares.get(id);
        // An unavailable person earns no credit. Recent opportunities count up to twice as much.
        if (share !== undefined) balance += (share - Number(served)) * (1 - age / (2 * rotationWindowDays));
      }
      const share = current.get(id)!;
      // A small share may never reach a whole turn before it expires. Spread its
      // rounding over calendar weeks, independent of where the preview starts.
      const due = share * rotationWindowDays < 7 && Math.floor((week + 1) * share) > Math.floor(week * share);
      const score = balance + (due ? 1 : share) / (1 + 4 * sameDay);
      const rest = lastTeamDate ? Math.min(rotationWindowDays + 1, (today - Date.parse(lastTeamDate)) / day) : rotationWindowDays + 1;
      const tie = (index + ordered.length - weekOfYear % ordered.length) % ordered.length;
      // Strict alternation would force a 50/50 split even for a 150% / 50% pair.
      return { candidate, avoidRepeat: repeat && share <= 0.5, score, rest, tie };
    });
    return ranked.sort((a, b) => Number(a.avoidRepeat) - Number(b.avoidRepeat)
      || Math.round((b.score - a.score) * 1e9) || b.rest - a.rest || a.tie - b.tie).map(item => item.candidate);
  }
}
