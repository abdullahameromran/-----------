import { mkdir, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { createInitialState } from '../../src/lib/clinic/seed';

export default async function setup() {
  const root = process.env.CLINIC_TEST_DATA_DIR!;
  await mkdir(root, { recursive: true });
  const state = createInitialState(); const id = randomUUID(); const patientId = state.patients[0].id;
  state.attachments.push({ id, patientId, visitId: '', name: 'legacy-reference.txt', mime: 'text/plain', size: 21, category: 'report', notes: '', archived: false, createdAt: new Date().toISOString() });
  const folder = path.join(root, 'patients', patientId, 'files');
  await mkdir(folder, { recursive: true }); await writeFile(path.join(folder, `${id}.bin`), 'Legacy fixture bytes.');
  await writeFile(path.join(root, 'database.json'), JSON.stringify(state, null, 2));
}
