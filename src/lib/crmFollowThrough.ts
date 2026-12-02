type FollowThroughEvent = {
  leadId: string; kind: string; loggedOn: string; happenedOn: string | null; nextContactOn: string | null;
};

/** Events arrive in recording order. Replacing an upcoming plan does not create two obligations. */
export function measureCrmFollowThrough(events: readonly FollowThroughEvent[], start: string, today: string) {
  const open = new Map<string, { due: string; logged: string }>();
  let total = 0, onTime = 0;
  function close(due: string, met: boolean) {
    if (due < start || due >= today) return;
    total++;
    if (met) onTime++;
  }
  for (const event of events) {
    if (event.kind === "reassign") continue;
    const plan = open.get(event.leadId);
    const outbound = event.kind === "called" || event.kind === "replied";
    if (plan && outbound && event.happenedOn && event.happenedOn >= plan.logged) {
      close(plan.due, event.happenedOn <= plan.due);
      open.delete(event.leadId);
    } else if (plan && plan.due !== event.nextContactOn) {
      if (event.loggedOn > plan.due) close(plan.due, false);
      open.delete(event.leadId);
    }
    if (event.nextContactOn && event.nextContactOn >= event.loggedOn && !open.has(event.leadId)) {
      open.set(event.leadId, { due: event.nextContactOn, logged: event.loggedOn });
    }
  }
  for (const plan of open.values()) close(plan.due, false);
  return { total, onTime };
}
