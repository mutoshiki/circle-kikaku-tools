// SDK imports are deferred until an explicitly configured emulator/staging/production runtime.
// The legacy production firebase-config.js is never imported by this entry.
import { buildHandoffRequest } from '../services/handoff-export.js';
import { assertHandoffAdmission } from '../services/handoff-client.js';
export const PRODUCTION_FIREBASE_TARGET = Object.freeze({
  projectId: 'sanpokai-tool',
  databaseURL: 'https://sanpokai-tool-default-rtdb.firebaseio.com',
});

export function assertFirebaseTarget({ config, mode, emulator, stagingProjectId }) {
  if (mode === 'emulator') {
    if (!['127.0.0.1', 'localhost', '::1'].includes(emulator?.host) || !String(config?.projectId || '').startsWith('demo-')) {
      throw new Error('Emulator requires a loopback host and demo project ID');
    }
    return;
  }
  if (mode === 'production') {
    if (config?.projectId !== PRODUCTION_FIREBASE_TARGET.projectId
      || config?.databaseURL !== PRODUCTION_FIREBASE_TARGET.databaseURL
      || !config?.apiKey
      || !config?.authDomain
      || !config?.appId) {
      throw new Error('Configured production project does not match the approved production project');
    }
    return;
  }
  if (mode !== 'staging' || !stagingProjectId || config?.projectId !== stagingProjectId || !/staging|preview|test/.test(stagingProjectId)) {
    throw new Error('An explicit staging project is required');
  }
}

export async function reserveAdmissionSlot({ config, db, dbSdk, auth, request, kind, fetchImpl = globalThis.fetch }) {
  const requestLabel = kind === 'handoff' ? '書類作成用の引き継ぎデータの作成依頼' : 'フォーム作成の依頼';
  const requestHash = kind === 'create' ? request.inputHash : request.input.tokenHash;
  const start = (Number.parseInt(requestHash.slice(0, 8), 16) % 40) + 1;
  const idToken = await authSdkToken(auth);
  const databaseBase = String(config.databaseURL).replace(/\/$/, '');
  for (let offset = 0; offset < 40; offset += 1) {
    const slotId = String(((start - 1 + offset) % 40) + 1).padStart(2, '0');
    const slotRef = dbSdk.ref(db, `formMakerV1/admission/slots/${slotId}`);
    const slotUrl = `${databaseBase}/formMakerV1/admission/slots/${slotId}.json?auth=${encodeURIComponent(idToken)}`;
    const reservation = { uid: auth.currentUser.uid, jobId: request.jobId, kind, requestHash, requestedAt: request.requestedAt };
    try {
      const response = await fetchImpl(slotUrl, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(reservation),
      });
      if (response.ok) return { slotId, requestedAt: request.requestedAt };
      if (response.status !== 412 && response.status !== 401 && response.status !== 403) {
        throw new Error(`${requestLabel}を受け付けられませんでした。時間をおいて、もう一度お試しください。`);
      }
    } catch (error) {
      if (error instanceof TypeError) throw new Error('サービスに接続できません。通信状態を確認して、もう一度お試しください。');
      if (!/^(412|401|403)$/.test(String(error?.status || ''))) throw error;
    }
    try {
      const existing = (await dbSdk.get(slotRef)).val();
      if (existing?.uid === auth.currentUser.uid && existing.jobId === request.jobId && existing.kind === kind &&
          existing.requestHash === requestHash && Number(existing.requestedAt) > 0) {
        return { slotId, requestedAt: Number(existing.requestedAt) };
      }
    } catch { /* this slot is empty or belongs to another owner */ }
  }
  throw new Error(`${requestLabel}が混み合っています。時間をおいて、もう一度お試しください。`);
}

async function authSdkToken(auth) {
  if (!auth?.currentUser?.getIdToken) throw new Error('企画データに接続できません。ページを再読み込みして、もう一度お試しください。');
  return auth.currentUser.getIdToken();
}

export async function createFirebaseTransport({ config, roomId, emulator, stagingProjectId, production = false }) {
  if (!/^[A-Za-z0-9_-]{6,80}$/.test(roomId)) throw new Error('企画リンクを確認してください。');
  const mode = emulator ? 'emulator' : production ? 'production' : 'staging';
  assertFirebaseTarget({ config, mode, emulator, stagingProjectId });
  const [appSdk, authSdk, dbSdk] = await Promise.all([import('firebase/app'), import('firebase/auth'), import('firebase/database')]);
  const app = appSdk.initializeApp(config, `react-${roomId}-${globalThis.crypto.randomUUID()}`);
  const auth = authSdk.getAuth(app);
  const db = dbSdk.getDatabase(app);
  if (emulator) {
    authSdk.connectAuthEmulator(auth, `http://${emulator.host}:${emulator.authPort}`, { disableWarnings: true });
    dbSdk.connectDatabaseEmulator(db, emulator.host, emulator.databasePort);
  }
  try { await authSdk.setPersistence(auth, authSdk.browserLocalPersistence); }
  catch { try { await authSdk.setPersistence(auth, authSdk.browserSessionPersistence); } catch { await authSdk.setPersistence(auth, authSdk.inMemoryPersistence); } }
  try { await authSdk.signInAnonymously(auth); }
  catch (error) { await appSdk.deleteApp(app); throw error; }
  const room = dbSdk.ref(db, `rooms/${roomId}`);
  const workspace = dbSdk.ref(db, `projectWorkspacesV1/${roomId}`);
  const projectEventType = dbSdk.ref(db, `projectEventTypesV1/${roomId}`);
  let offset = 0;
  let aligned = false;
  const stopClock = dbSdk.onValue(dbSdk.ref(db, '.info/serverTimeOffset'), snapshot => { offset = Number(snapshot.val() || 0); aligned = true; });
  const subscriptions = new Set();
  let disposed = false;
  return Object.freeze({
    clock: { now: () => Date.now() + offset, isServerAligned: () => aligned },
    subscribe(listener, onError) {
      if (disposed) throw new Error('Transport is disposed');
      const stop = dbSdk.onValue(room, snapshot => listener(snapshot.val()), onError);
      subscriptions.add(stop);
      return () => { stop(); subscriptions.delete(stop); };
    },
    async transaction(updater) { const result = await dbSdk.runTransaction(room, updater, { applyLocally: false }); return { committed: result.committed, value: result.snapshot.val() }; },
    async createRoomIfAbsent(initialRoom) {
      const result = await dbSdk.runTransaction(room, current => current == null ? initialRoom : undefined, { applyLocally: false });
      return { created: result.committed, value: result.snapshot.val() };
    },
    subscribeWorkspace(listener, onError) {
      if (disposed) throw new Error('Transport is disposed');
      const stop = dbSdk.onValue(workspace, snapshot => listener(snapshot.val()), onError);
      subscriptions.add(stop);
      return () => { stop(); subscriptions.delete(stop); };
    },
    async transactionWorkspace(updater) {
      if (disposed) throw new Error('Transport is disposed');
      const result = await dbSdk.runTransaction(workspace, updater, { applyLocally: false });
      return { committed: result.committed, value: result.snapshot.val() };
    },
    subscribeProjectEventType(listener, onError) {
      if (disposed) throw new Error('Transport is disposed');
      const stop = dbSdk.onValue(projectEventType, snapshot => listener(snapshot.val()), onError);
      subscriptions.add(stop);
      return () => { stop(); subscriptions.delete(stop); };
    },
    async ensureProjectEventType(value) {
      if (disposed) throw new Error('Transport is disposed');
      // The write rule protects the established value and allows retries with the same value.
      await dbSdk.set(projectEventType, value);
    },
    async reserveApplicationFormLink(targetRoomId, reservation) {
      if (disposed || targetRoomId !== roomId) throw new Error('応募フォームを作成する企画を確認できません。企画画面を開き直してください。');
      if (!reservation || reservation.schemaVersion !== 1 || !/^[A-Za-z0-9_-]{16,80}$/.test(String(reservation.jobId || '')) ||
          !/^[a-f0-9]{64}$/.test(String(reservation.tokenHash || '')) || reservation.state !== 'pending' ||
          !Number.isSafeInteger(reservation.requestedAt) || !Number.isSafeInteger(reservation.expiresAt) || reservation.expiresAt <= reservation.requestedAt) {
        throw new Error('応募フォームの作成を開始できませんでした。企画画面を開き直して、もう一度お試しください。');
      }
      const applicationSync = (await dbSdk.get(dbSdk.ref(db, `rooms/${roomId}/meta/applicationSync`))).val();
      if (applicationSync) throw new Error('この企画には応募フォームが連携済みです。');
      const link = dbSdk.ref(db, `projectFormLinksV1/${roomId}`);
      const result = await dbSdk.runTransaction(link, current => {
        if (current && current.jobId === reservation.jobId && current.tokenHash === reservation.tokenHash) return undefined;
        if (current && current.state !== 'failed' && Number(current.expiresAt) > reservation.requestedAt) return undefined;
        return reservation;
      }, { applyLocally: false });
      const value = result.snapshot.val();
      if (!result.committed && (value?.jobId !== reservation.jobId || value?.tokenHash !== reservation.tokenHash)) {
        throw new Error('この企画では応募フォームの作成がすでに始まっています。フォームメーカーで状況を確認してください。');
      }
      return value;
    },
    async markParticipantSelectionUnconfirmed(targetRoomId) {
      if (disposed || targetRoomId !== roomId) throw new Error('応募フォームを作成する企画を確認できません。企画画面を開き直してください。');
      if (!(await dbSdk.get(room)).val()) throw new Error('応募フォームを作成する企画が見つかりません。企画画面を開き直してください。');
      // RTDB transactions may start with an uncached local null even after get().
      // Keep a live value listener through the transaction so its updater sees
      // the server room and cannot mistake an existing room for a missing one.
      let stopWarm;
      let warmTimer;
      const roomReady = new Promise((resolve, reject) => {
        let settled = false;
        stopWarm = dbSdk.onValue(room, snapshot => {
          if (settled || !snapshot.val()) return;
          settled = true;
          if (warmTimer) clearTimeout(warmTimer);
          resolve();
        }, error => {
          if (settled) return;
          settled = true;
          if (warmTimer) clearTimeout(warmTimer);
          reject(error);
        });
        subscriptions.add(stopWarm);
        warmTimer = setTimeout(() => {
          if (settled) return;
          settled = true;
          reject(new Error('企画データを読み込めませんでした。通信状態を確認してください。'));
        }, 10000);
      });
      let result;
      try {
        await roomReady;
        result = await dbSdk.runTransaction(room, current => {
          if (!current || current.meta?.applicationSync || current.meta?.participantSelectionConfirmed === false || current.meta?.participantSelectionConfirmed === true) return undefined;
          return { ...current, meta: { ...(current.meta || {}), participantSelectionConfirmed: false } };
        }, { applyLocally: false });
      } finally {
        if (warmTimer) clearTimeout(warmTimer);
        if (stopWarm) { stopWarm(); subscriptions.delete(stopWarm); }
      }
      const value = result.snapshot.val();
      if (!value) throw new Error('応募フォームを作成する企画が見つかりません。企画画面を開き直してください。');
      if (value.meta?.applicationSync) throw new Error('この企画には応募フォームが連携済みです。');
      if (![false, true].includes(value.meta?.participantSelectionConfirmed)) throw new Error('参加者の確認状態を保存できませんでした。画面を開き直してください。');
      return { committed: result.committed, value };
    },
    update: patch => dbSdk.update(room, patch),
    subscribeApplicationMetadata(listener, onError) {
      const stop = dbSdk.onValue(dbSdk.ref(db, `rooms/${roomId}/meta/applicationSync`), snapshot => listener(snapshot.val()), onError);
      subscriptions.add(stop);
      return () => { stop(); subscriptions.delete(stop); };
    },
    async enqueueHandoffExport({ projectId: requestedProjectId, token, responseKeys, manualParticipantIds, jobId }) {
      if (!auth.currentUser?.uid) throw new Error('企画データに接続できません。ページを再読み込みして、もう一度お試しください。');
      if (requestedProjectId !== roomId) throw new Error('CSVを作成する企画を確認できません。企画を開き直してください。');
      const authUid = auth.currentUser.uid;
      const status = (await dbSdk.get(dbSdk.ref(db, 'formMakerV1/status'))).val();
      const testOwner = status?.acceptanceMode === 'test'
        ? (await dbSdk.get(dbSdk.ref(db, `formMakerV1/testOwners/${authUid}`))).val()
        : false;
      assertHandoffAdmission(status, testOwner);
      const request = await buildHandoffRequest({ projectId: roomId, token, responseKeys, manualParticipantIds, jobId });
      const admission = await reserveAdmissionSlot({ config, db, dbSdk, auth, request, kind: 'handoff' });
      request.admissionSlotId = admission.slotId;
      request.requestedAt = admission.requestedAt;
      try {
        await dbSdk.set(dbSdk.ref(db, `formMakerV1/users/${authUid}/handoffs/${request.jobId}`), request);
      } catch (error) {
        try {
          const raced = (await dbSdk.get(dbSdk.ref(db, `formMakerV1/users/${authUid}/handoffs/${request.jobId}`))).val();
          if (raced?.jobId === request.jobId && raced.input?.tokenHash === request.input.tokenHash &&
              raced.input?.responseKeys === request.input.responseKeys && raced.admissionSlotId === request.admissionSlotId) return { jobId: request.jobId };
        } catch { /* leave the reservation for the worker's orphan cleanup */ }
        throw error;
      }
      return { jobId: request.jobId };
    },
    async getHandoffExport(jobId) {
      if (!auth.currentUser?.uid || !/^[A-Za-z0-9_-]{16,80}$/.test(String(jobId || ''))) return null;
      return (await dbSdk.get(dbSdk.ref(db, `formMakerV1/users/${auth.currentUser.uid}/handoffs/${jobId}`))).val();
    },
    async dispose() {
      if (disposed) return;
      disposed = true;
      stopClock();
      for (const stop of subscriptions) stop();
      subscriptions.clear();
      dbSdk.goOffline(db);
      // RTDB activates Auth's proactive token refresh. deleteApp alone in this
      // SDK version leaves that timer alive; sign out this owned app first.
      try { await authSdk.signOut(auth); } finally { await appSdk.deleteApp(app); }
    },
  });
}
