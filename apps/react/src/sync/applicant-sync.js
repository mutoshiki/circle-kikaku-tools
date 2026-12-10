// The room root is authoritative for application metadata and participant
// state. This child listener only coordinates readiness; it never reconciles
// participant records from a read.
export function createApplicantSync({ store, transport, roomSync = null, onError = () => {} }) {
  let stopMetadata;
  let stopReadiness;
  let running = false;
  let hasPendingMetadata = false;
  let pendingMetadata;
  const roomReady = () => !roomSync || roomSync.getSnapshot().hasLoadedRoom;
  function acceptMetadata(value) {
    pendingMetadata = value;
    hasPendingMetadata = true;
    if (roomReady()) {
      hasPendingMetadata = false;
      const canonical = store.getSnapshot().meta?.applicationSync;
      // Room snapshots are authoritative. The child listener is retained only
      // for readiness ordering; stale or duplicate child events never replace
      // the canonical form payload or reconcile participant records.
      if (canonical?.formId !== pendingMetadata?.formId || canonical?.version !== pendingMetadata?.version) {
        pendingMetadata = undefined;
        return;
      }
      pendingMetadata = undefined;
    }
  }
  function resumeAfterRoomLoad() {
    if (!roomReady()) return;
    if (hasPendingMetadata) {
      const pending = pendingMetadata;
      hasPendingMetadata = false;
      pendingMetadata = undefined;
      acceptMetadata(pending);
    }
  }
  return Object.freeze({
    start() {
      if (running) return;
      running = true;
      stopMetadata = transport?.subscribeApplicationMetadata(value => { if (running) acceptMetadata(value); }, onError);
      stopReadiness = roomSync?.subscribe(resumeAfterRoomLoad);
      resumeAfterRoomLoad();
    },
    dispose() { running = false; stopMetadata?.(); stopReadiness?.(); stopMetadata = null; stopReadiness = null; hasPendingMetadata = false; pendingMetadata = undefined; },
  });
}
