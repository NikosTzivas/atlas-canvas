const { contextBridge, ipcRenderer } = require("electron");
const call = (channel, ...args) => ipcRenderer.invoke(channel, ...args);
contextBridge.exposeInMainWorld("atlas", {
  isDesktop: true,
  telegram: {
    status: () => call("telegram:status"),
    saveConfig: (cfg) => call("telegram:saveConfig", cfg),
    detectChat: () => call("telegram:detectChat"),
    test: () => call("telegram:test"),
    sendImage: (buffer, caption, original) => call("telegram:sendImage", buffer, caption, original),
  },
  fs: {
    roots: () => call("fs:roots"),
    pick: () => call("fs:pick"),
    removeRoot: (id) => call("fs:removeRoot", id),
    readdir: (id, rel) => call("fs:readdir", id, rel),
    stat: (id, rel) => call("fs:stat", id, rel),
    scan: (id, maxDepth, skip) => call("fs:scan", id, maxDepth, skip),
    touch: (id, rel) => call("fs:touch", id, rel),
    mkdir: (id, rel) => call("fs:mkdir", id, rel),
    remove: (id, rel) => call("fs:remove", id, rel),
    writeBegin: (id, rel) => call("fs:writeBegin", id, rel),
    writeChunk: (wid, chunk) => call("fs:writeChunk", wid, chunk),
    writeEnd: (wid) => call("fs:writeEnd", wid),
    writeAbort: (wid) => call("fs:writeAbort", wid),
  },
  backup: {
    status: () => call("backup:status"),
    pick: () => call("backup:pick"),
    remove: (p) => call("backup:remove", p),
    config: (c) => call("backup:config", c),
    run: (all) => call("backup:run", all === true),
  },
  sync: {
    status: () => call("sync:status"),
    setEnabled: (on) => call("sync:setEnabled", on),
    resetCode: () => call("sync:resetCode"),
    publish: (msg) => call("sync:publish", msg),
    unpublish: () => call("sync:unpublish"),
    fileReply: (reqId, file) => call("sync:fileReply", reqId, file),
    onRemote: (cb) => {
      const fn = (_e, payload) => cb(payload);
      ipcRenderer.on("sync:remote", fn);
      return () => ipcRenderer.removeListener("sync:remote", fn);
    },
    onNeedFile: (cb) => {
      const fn = (_e, payload) => cb(payload);
      ipcRenderer.on("sync:needFile", fn);
      return () => ipcRenderer.removeListener("sync:needFile", fn);
    },
  },
  reminders: { sync: (list, board, label) => call("reminders:sync", list, board, label) },
  board: {
    load: (id) => call("board:load", id),
    save: (json, id) => call("board:save", json, id),
    index: () => call("board:index"),
    saveIndex: (json) => call("board:saveIndex", json),
    remove: (id) => call("board:remove", id),
  },
});
