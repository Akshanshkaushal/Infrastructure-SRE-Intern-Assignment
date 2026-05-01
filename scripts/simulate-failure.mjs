import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';

const __dirname = dirname(fileURLToPath(import.meta.url));
const args = new Map(process.argv.slice(2).map((arg, index, all) => {
  if (!arg.startsWith('--')) {
    return [arg, true];
  }
  return [arg.slice(2), all[index + 1]?.startsWith('--') ? true : all[index + 1] || true];
}));

const url = args.get('url') || 'http://localhost:8080/api/v1/signals';
const file = args.get('file') || resolve(__dirname, '../sample-data/failure-events.json');
const batchSize = Number(args.get('batch-size') || 100);
const scenario = JSON.parse(await readFile(file, 'utf8'));

function expandSignals(definitions) {
  const baseTime = Date.now();
  return definitions.flatMap((definition, definitionIndex) => {
    const count = Number(definition.burst_count || 1);
    return Array.from({ length: count }, (_, index) => ({
      signal_id: randomUUID(),
      component_id: definition.component_id,
      component_type: definition.component_type,
      event_type: definition.event_type,
      message: definition.message,
      source: definition.source,
      received_at: new Date(baseTime + definitionIndex * 2000 + index * 40).toISOString(),
      payload: {
        ...definition.payload,
        sample_index: index
      }
    }));
  });
}

const signals = expandSignals(scenario.signals);
let accepted = 0;

for (let index = 0; index < signals.length; index += batchSize) {
  const batch = signals.slice(index, index + batchSize);
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': 'local-simulator' },
    body: JSON.stringify({ signals: batch })
  });
  const body = await response.json();
  if (!response.ok) {
    throw new Error(`ingestion failed: ${response.status} ${JSON.stringify(body)}`);
  }
  accepted += body.accepted;
  console.log(`accepted ${accepted}/${signals.length}`);
}

console.log(`submitted scenario "${scenario.scenario}" with ${accepted} signals`);
