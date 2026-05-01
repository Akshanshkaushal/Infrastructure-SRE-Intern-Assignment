export class DebounceWindowPolicy {
  constructor(windowMs = 10000) {
    this.windowMs = windowMs;
  }

  canReuse(existingWindow, signalTimestamp) {
    if (!existingWindow?.workItemId || !existingWindow?.windowStart) {
      return false;
    }
    const windowStart = new Date(existingWindow.windowStart).getTime();
    const signalTime = new Date(signalTimestamp).getTime();
    if (Number.isNaN(windowStart) || Number.isNaN(signalTime)) {
      return false;
    }
    return signalTime - windowStart >= 0 && signalTime - windowStart < this.windowMs;
  }
}
