const { contextBridge, ipcRenderer } = require("electron");
const call = (channel, ...args) => ipcRenderer.invoke(channel, ...args);
contextBridge.exposeInMainWorld("atlas", {
  isDesktop: true,
  telegram: {
    status: () => call("telegram:status"),
    saveConfig: (cfg) => call("telegram:saveConfig", cfg),
    detectChat: () => call("telegram:detectChat"),
    test: () => call("telegram:test"),
    sendImage: (buffer, caption) => call("telegram:sendImage", buffer, caption),
  },
  fs: {
    roots: () => call("fs:roots"),
    pick: () => call("fs:pick"),
    removeRoot: (id) => call("fs:removeRoot", id),
    readdir: (id, rel) => call("fs:readdir", id, rel),
    stat: (id, rel) => call("fs:stat", id, rel),
    touch: (id, rel) => call("fs:touch", id, rel),
    mkdir: (id, rel) => call("fs:mkdir", id, rel),
    remove: (id, rel) => call("fs:remove", id, rel),
    writeBegin: (id, rel) => call("fs:writeBegin", id, rel),
    writeChunk: (wid, chunk) => call("fs:writeChunk", wid, chunk),
    writeEnd: (wid) => call("fs:writeEnd", wid),
    writeAbort: (wid) => call("fs:writeAbort", wid),
  },
  reminders: { sync: (list) => call("reminders:sync", list) },
  board: { load: () => call("board:load"), save: (json) => call("board:save", json) },
});
