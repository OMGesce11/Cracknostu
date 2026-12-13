"use strict";

/** Tab strip native menu; click returns an action to the window that requested it. */
function buildTabMenu(state, choose) {
  const item = (id, label, options = {}) => ({ label, ...options, click: () => choose(id) });
  const sep = () => ({ type: "separator" });
  return [
    item("new-right", "Sağa yeni sekme", { accelerator: "CmdOrCtrl+T", registerAccelerator: false }),
    item("reload", "Yeniden Yükle", { accelerator: "CmdOrCtrl+R", registerAccelerator: false }),
    item("pin", state.pinned ? "Sabitlemeyi Kaldır" : "Sabitle"),
    item("mute", state.muted ? "Sekmenin sesini aç" : "Sekmenin sesini kapat", { enabled: state.canMute }),
    sep(),
    item("split-v", "Sağa böl", { enabled: state.hasOther }),
    item("split-h", "Aşağı böl", { enabled: state.hasOther }),
    item("grid", "Izgaraya ekle", { enabled: state.hasOther }),
    item("detach", "Yeni pencerede aç", { enabled: state.canDetach }),
    item("vault", "Çevrimdışı Kasaya Kaydet", { enabled: state.canSave }),
    sep(),
    item("close", "Kapat", { accelerator: "CmdOrCtrl+W", registerAccelerator: false }),
    item("close-others", "Diğer sekmeleri kapat", { enabled: state.canCloseOthers }),
    item("close-right", "Sağdaki sekmeleri kapat", { enabled: state.hasRight }),
    item("reopen", "Kapatılan sekmeyi yeniden aç", { accelerator: "CmdOrCtrl+Shift+T", registerAccelerator: false, enabled: state.canReopen }),
  ];
}
module.exports = { buildTabMenu };
