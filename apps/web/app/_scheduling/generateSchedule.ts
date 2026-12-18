import type { Person } from '../_people/types';
import type { RecurringService, Slot } from '../_services/types';
import type { EventSegment, ScheduledEvent } from './types';
import { slotOccursOn, serviceOccursOn, eventStaffing, withSegments, eventAssignments } from './schedule';

export function buildSchedule({
  start, end, rangeStart, rangeEnd, events, services, teamSlots, teamPeople,
}: {
  start: Date; end: Date; rangeStart: string; rangeEnd: string; events: ScheduledEvent[];
  services: RecurringService[]; teamSlots: Slot[]; teamPeople: Person[];
}) {
  const candidates = events.filter(item => {
    if (!item.serviceId || item.date < rangeStart || item.date > rangeEnd) return true;
    const service = services.find(candidate => candidate.id === item.serviceId);
    return !service || serviceOccursOn(service, new Date(`${item.date}T12:00:00Z`));
  });
  const generated: ScheduledEvent[] = [];
  const lastAssigned = new Map<string, string>();
  events.filter(item => item.date < rangeStart).forEach(item => eventAssignments(item, teamSlots).forEach(({ personId, teamId }) => {
    const key = `${teamId}:${personId}`;
    if (!lastAssigned.has(key) || lastAssigned.get(key)! < item.date) lastAssigned.set(key, item.date);
  }));
  for (const date = new Date(start); date <= end; date.setUTCDate(date.getUTCDate() + 1)) {
    const dateString = date.toISOString().slice(0, 10);
    const todaysServices = services.filter(service => serviceOccursOn(service, date));
    for (const service of todaysServices) {
      const serviceIndex = candidates.findIndex(item => item.date === dateString && item.serviceId === service.id);
      const existingService = serviceIndex >= 0 ? candidates[serviceIndex] : undefined;
      const recurringSlotIds = new Set(teamSlots.filter(slot => slot.serviceId === service.id && slotOccursOn(slot, date, service)).map(slot => slot.id));
      const segments = (existingService?.segments ?? []).filter(segment => !segment.slotId || recurringSlotIds.has(segment.slotId));
      const serviceEvent: ScheduledEvent = {
        ...(existingService ?? { id: `service-${service.id}-${dateString}`, date: dateString }),
        title: service.name,
        time: service.time,
        serviceId: service.id,
        personIds: [...new Set(segments.flatMap(segment => segment.personIds))],
        segments,
      };
      if (serviceIndex >= 0) candidates[serviceIndex] = serviceEvent;
      else candidates.push(serviceEvent);
      if (!existingService) generated.push(serviceEvent);
    }
    const matchingSlots = teamSlots.filter(slot => {
      const service = services.find(item => item.id === slot.serviceId);
      return Boolean(service && todaysServices.some(item => item.id === service.id) && slotOccursOn(slot, date, service));
    })
      .sort((a, b) => {
        const aEvent = candidates.find(item => item.date === dateString && item.serviceId === a.serviceId);
        const bEvent = candidates.find(item => item.date === dateString && item.serviceId === b.serviceId);
        const aMode = aEvent?.segments?.find(segment => segment.slotId === a.id)?.staffing.mode ?? a.staffing.mode;
        const bMode = bEvent?.segments?.find(segment => segment.slotId === b.id)?.staffing.mode ?? b.staffing.mode;
        return Number(bMode === 'all') - Number(aMode === 'all') || a.time.localeCompare(b.time);
      });
    const todayEvents = candidates.filter(item => item.date === dateString);
    const assignedToday = new Map<string, number>();
    todayEvents.forEach(item => eventAssignments(item, teamSlots).filter(({ personId }) => teamPeople.some(person => person.id === personId && person.active && !person.blackouts.includes(dateString))).forEach(({ personId, teamId }) => {
      const key = `${teamId}:${personId}`;
      assignedToday.set(key, (assignedToday.get(key) ?? 0) + 1);
      lastAssigned.set(key, dateString);
    }));
    for (const slot of matchingSlots) {
      const service = services.find(item => item.id === slot.serviceId);
      const existingService = service ? candidates.find(item => item.date === dateString && item.serviceId === service.id) : undefined;
      const existingSegment = existingService?.segments?.find(segment => segment.slotId === slot.id);
      const existing = service ? undefined : candidates.find(item => item.date === dateString && item.slotId === slot.id);
      const staffing = existingSegment?.staffing ?? (existing ? eventStaffing(existing, slot) : slot.staffing);
      const available = teamPeople.filter(person => person.active && person.teams.includes(slot.teamId) && person.slots.includes(slot.id) && !person.blackouts.includes(dateString));
      const availableIds = new Set(available.map(person => person.id));
      const currentIds = existingSegment?.personIds ?? existing?.personIds ?? [];
      const retainedIds = currentIds.filter(personId => availableIds.has(personId));
      let selected: Person[] = [];
      let assignedIds: string[];
      if (staffing.mode === 'all') {
        assignedIds = available.map(person => person.id);
      } else {
        const eligibleCount = teamPeople.filter(person => person.active && person.teams.includes(slot.teamId) && person.slots.includes(slot.id)).length;
        const selectedWeeks = slot.weeksOfMonth ?? (slot.firstOnly ? [1] : [1, 2, 3, 4, 5]);
        const serviceWeeks = service?.repeatMode === 'weekday' ? service.weeksOfMonth : [1, 2, 3, 4, 5];
        const recurringWeeks = selectedWeeks.filter(week => serviceWeeks.includes(week));
        const occurrenceDays = service?.repeatMode === 'monthly-date' || slot.repeatMode === 'monthly-date' ? 30 : 28 / Math.max(recurringWeeks.length, 1);
        const targetCount = Math.max(staffing.count, 1);
        const keptIds = retainedIds.slice(0, targetCount);
        const remaining = Math.max(targetCount - keptIds.length, 0);
        selected = [...available].map(person => {
          const assignmentKey = `${slot.teamId}:${person.id}`;
          const lastDate = lastAssigned.get(assignmentKey);
          const daysSince = lastDate ? (start.getTime() - new Date(`${lastDate}T12:00:00Z`).getTime()) / 86400000 + (date.getTime() - start.getTime()) / 86400000 : 36500;
          const baseInterval = occurrenceDays * eligibleCount / targetCount;
          const targetInterval = baseInterval * 100 / Math.max(person.frequency[slot.id] ?? 100, 1);
          const sameDayPenalty = 1 + (assignedToday.get(assignmentKey) ?? 0) * 4;
          return { person, score: (daysSince / Math.max(targetInterval, 1)) / sameDayPenalty };
        }).filter(candidate => !keptIds.includes(candidate.person.id)).sort((a, b) => b.score - a.score).slice(0, remaining).map(candidate => candidate.person);
        assignedIds = [...keptIds, ...selected.map(person => person.id)];
      }
      if (existing && currentIds.length === assignedIds.length && currentIds.every((id, index) => id === assignedIds[index])) continue;
      if (existingSegment && currentIds.length === assignedIds.length && currentIds.every((id, index) => id === assignedIds[index])) continue;
      if (service && existingService) {
        const segment: EventSegment = { id: existingSegment?.id ?? `seg-${dateString}-${slot.id}`, title: existingSegment?.title ?? slot.name, time: existingSegment?.time ?? slot.time, slotId: slot.id, personIds: assignedIds, staffing };
        const updatedSegments = (existingService.segments ?? []).map(item => item.slotId === slot.id ? segment : item).concat(existingSegment ? [] : [segment]);
        const updatedService = withSegments(existingService, updatedSegments);
        const serviceIndex = candidates.findIndex(item => item.id === updatedService.id);
        if (serviceIndex >= 0) candidates[serviceIndex] = updatedService;
        generated.push(updatedService);
        assignedIds.filter(personId => !currentIds.includes(personId)).forEach(personId => {
          const assignmentKey = `${slot.teamId}:${personId}`;
          assignedToday.set(assignmentKey, (assignedToday.get(assignmentKey) ?? 0) + 1);
          lastAssigned.set(assignmentKey, dateString);
        });
        continue;
      }
      const updated: ScheduledEvent = existing
        ? { ...existing, personIds: assignedIds }
        : { id: `g-${dateString}-${slot.id}`, title: slot.name, date: dateString, time: slot.time, personIds: assignedIds, slotId: slot.id };
      generated.push(updated);
      if (existing) {
        const index = candidates.findIndex(item => item.id === existing.id);
        candidates[index] = updated;
      } else candidates.push(updated);
      assignedIds.filter(personId => !currentIds.includes(personId)).forEach(personId => {
        const assignmentKey = `${slot.teamId}:${personId}`;
        assignedToday.set(assignmentKey, (assignedToday.get(assignmentKey) ?? 0) + 1);
        lastAssigned.set(assignmentKey, dateString);
      });
    }
  }
  return { candidates, generated };
}
