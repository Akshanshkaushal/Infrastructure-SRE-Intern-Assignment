import { isRcaComplete } from './rcaValidation.js';

export const WorkItemStatus = Object.freeze({
  OPEN: 'OPEN',
  INVESTIGATING: 'INVESTIGATING',
  RESOLVED: 'RESOLVED',
  CLOSED: 'CLOSED'
});

class WorkItemState {
  constructor(status, allowedTargets) {
    this.status = status;
    this.allowedTargets = allowedTargets;
  }

  assertCanTransition(targetStatus, context = {}) {
    if (!this.allowedTargets.includes(targetStatus)) {
      throw new Error(`cannot transition work item from ${this.status} to ${targetStatus}`);
    }
    if (targetStatus === WorkItemStatus.CLOSED && !isRcaComplete(context.rca)) {
      throw new Error('cannot close work item without a complete RCA');
    }
  }
}

const states = {
  [WorkItemStatus.OPEN]: new WorkItemState(WorkItemStatus.OPEN, [
    WorkItemStatus.INVESTIGATING,
    WorkItemStatus.RESOLVED
  ]),
  [WorkItemStatus.INVESTIGATING]: new WorkItemState(WorkItemStatus.INVESTIGATING, [
    WorkItemStatus.OPEN,
    WorkItemStatus.RESOLVED
  ]),
  [WorkItemStatus.RESOLVED]: new WorkItemState(WorkItemStatus.RESOLVED, [
    WorkItemStatus.INVESTIGATING,
    WorkItemStatus.CLOSED
  ]),
  [WorkItemStatus.CLOSED]: new WorkItemState(WorkItemStatus.CLOSED, [])
};

export function assertValidTransition(currentStatus, targetStatus, context = {}) {
  const state = states[currentStatus];
  if (!state) {
    throw new Error(`unknown current status ${currentStatus}`);
  }
  if (!states[targetStatus]) {
    throw new Error(`unknown target status ${targetStatus}`);
  }
  state.assertCanTransition(targetStatus, context);
}
