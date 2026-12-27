import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { ElectricalProject } from '../engine/types';
import { auth, db, handleFirestoreError, OperationType } from './firebase';

const COLLECTION_NAME = 'projects';
const ID_REGEX = /^[a-zA-Z0-9_-]+$/;

function sanitizeProjectId(id: string): string {
  const cleaned = id.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 100);
  return ID_REGEX.test(cleaned) && cleaned.length > 0 ? cleaned : `proj-${Date.now().toString(36)}`;
}

// Enforce firebase-blueprint.json payload bounds before writing
function sanitizeProjectPayload(project: ElectricalProject, ownerId: string) {
  const clip = (s: string | undefined, max: number) => (s ?? '').toString().slice(0, max);

  const safeRooms = (project.rooms ?? []).slice(0, 60).map((r) => ({
    id: clip(r.id, 80),
    name: clip(r.name, 100),
    kind: r.kind,
    areaM2: Number(Math.max(0.5, Math.min(2000, r.areaM2 || 10))),
    perimeterM: Number(Math.max(2, Math.min(400, r.perimeterM || 12))),
    x: Number(r.x || 0),
    z: Number(r.z || 0),
    width: Number(Math.max(1, Math.min(80, r.width || 4))),
    depth: Number(Math.max(1, Math.min(80, r.depth || 4))),
    ceilingHeightM: Number(Math.max(2, Math.min(10, r.ceilingHeightM || 2.8))),
  }));

  const safeCircuits = (project.circuits ?? []).slice(0, 80).map((c) => ({
    id: clip(c.id, 80),
    code: clip(c.code, 16),
    name: clip(c.name, 140),
    roomId: clip(c.roomId, 80),
    type: c.type,
    voltage: Number(c.voltage || 127),
    powerVA: Number(Math.max(10, Math.min(100000, c.powerVA || 100))),
    powerFactor: Number(Math.max(0.5, Math.min(1, c.powerFactor || 0.92))),
    quantity: Number(Math.max(1, Math.min(200, Math.round(c.quantity || 1)))),
    lengthM: Number(Math.max(1, Math.min(500, c.lengthM || 10))),
    phase: c.phase,
    installationMethod: c.installationMethod,
    groupingCount: Number(Math.max(1, Math.min(20, Math.round(c.groupingCount || 1)))),
    ambientTempC: Number(Math.max(5, Math.min(60, c.ambientTempC || 30))),
    hasDR: Boolean(c.hasDR),
    isWetArea: Boolean(c.isWetArea),
    demandFactor: Number(Math.max(0.1, Math.min(1, c.demandFactor || 0.8))),
    manualSectionMm2: c.manualSectionMm2 ?? null,
    manualBreakerA: c.manualBreakerA ?? null,
    curve: c.curve === 'B' ? 'B' : 'C',
    notes: clip(c.notes, 300),
  }));

  return {
    ownerId,
    name: clip(project.name || 'Projeto Residencial', 140),
    clientName: clip(project.clientName, 140),
    address: clip(project.address, 240),
    engineerName: clip(project.engineerName, 140),
    creaNumber: clip(project.creaNumber, 60),
    artNumber: clip(project.artNumber, 60),
    normReference: clip(project.normReference || 'ABNT NBR 5410:2004 / NBR 14136', 100),
    status: project.status,
    supplyType: project.supplyType,
    voltageSystem: project.voltageSystem,
    feederLengthM: Number(Math.max(1, Math.min(300, project.feederLengthM || 12))),
    ambientTempC: Number(Math.max(5, Math.min(60, project.ambientTempC || 30))),
    maxVoltageDropCircuitPct: Number(Math.max(1, Math.min(10, project.maxVoltageDropCircuitPct || 4))),
    maxVoltageDropTotalPct: Number(Math.max(1, Math.min(15, project.maxVoltageDropTotalPct || 7))),
    rooms: safeRooms,
    circuits: safeCircuits,
    budget: {
      targetBudgetBRL: Number(Math.max(0, Math.min(10000000, project.budget?.targetBudgetBRL ?? 15000))),
      laborPercent: Number(Math.max(0, Math.min(200, project.budget?.laborPercent ?? 40))),
      laborFixedBRL: Number(Math.max(0, Math.min(5000000, project.budget?.laborFixedBRL ?? 0))),
      useFixedLabor: Boolean(project.budget?.useFixedLabor),
      bdiPercent: Number(Math.max(0, Math.min(100, project.budget?.bdiPercent ?? 15))),
      energyTariffBRL: Number(Math.max(0.1, Math.min(20, project.budget?.energyTariffBRL ?? 0.92))),
      overrides: project.budget?.overrides ?? {},
    },
  };
}

export async function listUserProjects(ownerId: string): Promise<ElectricalProject[]> {
  try {
    const q = query(
      collection(db, COLLECTION_NAME),
      where('ownerId', '==', ownerId),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      return {
        ...(data as unknown as ElectricalProject),
        id: d.id,
        createdAt:
          data.createdAt && typeof (data.createdAt as { toDate?: () => Date }).toDate === 'function'
            ? (data.createdAt as { toDate: () => Date }).toDate().toISOString()
            : (data.createdAt as string | undefined),
        updatedAt:
          data.updatedAt && typeof (data.updatedAt as { toDate?: () => Date }).toDate === 'function'
            ? (data.updatedAt as { toDate: () => Date }).toDate().toISOString()
            : (data.updatedAt as string | undefined),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, COLLECTION_NAME);
  }
}

export async function createCloudProject(project: ElectricalProject): Promise<string> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Usuário não autenticado.');
  const safeId = sanitizeProjectId(project.id);
  const path = `${COLLECTION_NAME}/${safeId}`;
  try {
    const payload = sanitizeProjectPayload(project, uid);
    await setDoc(doc(db, COLLECTION_NAME, safeId), {
      ...payload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return safeId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCloudProject(project: ElectricalProject): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Usuário não autenticado.');
  const safeId = sanitizeProjectId(project.id);
  const path = `${COLLECTION_NAME}/${safeId}`;
  try {
    const payload = sanitizeProjectPayload(project, uid);
    // Exclude immutable ownerId/createdAt from update diff
    const { ownerId: _ignored, ...updatable } = payload;
    void _ignored;
    await updateDoc(doc(db, COLLECTION_NAME, safeId), {
      ...updatable,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCloudProject(projectId: string): Promise<void> {
  const safeId = sanitizeProjectId(projectId);
  const path = `${COLLECTION_NAME}/${safeId}`;
  try {
    await deleteDoc(doc(db, COLLECTION_NAME, safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
