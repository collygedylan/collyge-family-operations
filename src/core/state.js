export const state = {
  username: null,
  tables: null,
  lastSync: null,
  online: false,
  syncing: false,
  cameraCaptureInFlight: false
};

export function setOffline() {
  state.online = false;
}
