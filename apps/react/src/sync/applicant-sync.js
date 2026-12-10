// Application metadata has its own remote owner. Derived accepted-participant
// fields still use ordinary canonical commands and entity patches.
export function createApplicantSync({ store, transport, roomSync = null, onError = () => {} }) {
  let stopRoom;
  let stopMetadata;
  let stopReadiness;
  let running = false;
  let applying = false;
  let hasPendingMetadata = false;
  let pendingMetadata;
  const roomReady = () => !roomSync || roomSync.getSnapshot().hasLoadedRoom;
  function reconcile() {
    if (!running || applying || !roomReady()) return;
    applying = true;
    try { store.command('syncApplicantDetails'); }
    catch (error) { onError(error); }
    finally { applying = false; }
  }
  function acceptMetadata(value) {
    pendingMetadata = value;
    hasPendingMetadata = true;
    if (roomReady()) {
      hasPendingMetadata = false;
      store.receiveApplicationMetadata(pendingMetadata);
      pendingMetadata = undefined;
    }
  }
  function resumeAfterRoomLoad() {
    if (!roomReady()) return;
    if (hasPendingMetadata) {
      hasPendingMetadata = false;
      store.receiveApplicationMetadata(pendingMetadata);
      pendingMetadata = undefined;
    }
    reconcile();
  }
  return Object.freeze({
    start() {
      if (running) return;
      running = true;
      stopRoom = store.subscribe(reconcile);
      stopMetadata = transport?.subscribeApplicationMetadata(value => { if (running) acceptMetadata(value); }, onError);
      stopReadiness = roomSync?.subscribe(resumeAfterRoomLoad);
      resumeAfterRoomLoad();
    },
    dispose() { running = false; stopRoom?.(); stopMetadata?.(); stopReadiness?.(); stopRoom = null; stopMetadata = null; stopReadiness = null; hasPendingMetadata = false; pendingMetadata = undefined; },
  });
}
