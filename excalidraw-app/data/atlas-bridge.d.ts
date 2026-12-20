// What desktop/preload.js exposes. Absent in a normal browser.
interface AtlasBridge {
  isDesktop: true;
  telegram: {
    status(): Promise<{
      configured: boolean;
      chatId: string;
      botName: string;
      encryptionAvailable: boolean;
    }>;
    saveConfig(cfg: { token?: string; chatId?: string }): Promise<{
      configured: boolean;
      chatId: string;
      botName: string;
      encryptionAvailable: boolean;
    }>;
    detectChat(): Promise<{ chatId: string; name: string }>;
    test(): Promise<boolean>;
    sendImage(buffer: ArrayBuffer, caption?: string): Promise<boolean>;
  };
  fs: {
    roots(): Promise<{ id: string; name: string; path: string }[]>;
    pick(): Promise<{ id: string; name: string; path: string } | null>;
    removeRoot(id: string): Promise<boolean>;
    readdir(id: string, rel: string): Promise<{ name: string; kind: "file" | "directory" }[]>;
    stat(
      id: string,
      rel: string,
    ): Promise<{ exists: boolean; kind?: string; size?: number; mtimeMs?: number }>;
    touch(id: string, rel: string): Promise<boolean>;
    mkdir(id: string, rel: string): Promise<boolean>;
    remove(id: string, rel: string): Promise<boolean>;
    writeBegin(id: string, rel: string): Promise<string>;
    writeChunk(wid: string, chunk: Uint8Array): Promise<boolean>;
    writeEnd(wid: string): Promise<boolean>;
    writeAbort(wid: string): Promise<boolean>;
  };
  reminders: { sync(list: ReminderItem[]): Promise<number> };
  board: { load(): Promise<string | null>; save(json: string): Promise<boolean> };
}

type ReminderRepeat = "none" | "daily" | "weekly";
interface ReminderItem {
  id: string;
  text: string;
  at: number;
  repeat: ReminderRepeat;
  withImage?: boolean;
  /** base64 PNG of the box, only when withImage */
  image?: string;
}

interface Window {
  atlas?: AtlasBridge;
}
