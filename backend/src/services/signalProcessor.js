import { resolveDebouncedWorkItem } from './debounceCoordinator.js';
import { createWorkItemForSignal, appendSignalToWorkItem } from './workItemService.js';
import { storeRawSignal, linkSignalToWorkItem } from './signalStore.js';
import { processedSignalsCounter, workItemsCreatedCounter } from './metrics.js';

export async function processSignal(signal) {
  const rawSignal = await storeRawSignal(signal);
  if (rawSignal?.work_item_id) {
    processedSignalsCounter.inc();
    return rawSignal.work_item_id;
  }

  const debounceResult = await resolveDebouncedWorkItem({
    componentId: signal.component_id,
    signalTimestamp: signal.received_at,
    createWorkItem: () => createWorkItemForSignal(signal)
  });

  let workItemId = debounceResult.workItemId;
  if (!debounceResult.created) {
    const workItem = await appendSignalToWorkItem(debounceResult.workItemId, signal);
    workItemId = workItem.id;
  } else {
    workItemsCreatedCounter.inc();
  }

  await linkSignalToWorkItem(signal.signal_id, workItemId);
  processedSignalsCounter.inc();
  return workItemId;
}
