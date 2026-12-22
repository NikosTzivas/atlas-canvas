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
    sendImage(buffer: ArrayBuffer, caption?: string, original?: boolean): Promise<boolean>;
  };
  backup: {
    status(): Promise<BackupStatus>;
    pick(): Promise<BackupStatus>;
    remove(path: string): Promise<BackupStatus>;
    config(cfg: { enabled?: boolean; intervalMin?: number }): Promise<BackupStatus>;
    run(all?: boolean): Promise<BackupStatus>;
  };
  fs: {
    roots(): Promise<{ id: string; name: string; path: string }[]>;
    pick(): Promise<{ id: string; name: string; path: string } | null>;
    removeRoot(id: string): Promise<boolean>;
    readdir(id: string, rel: string): Promise<{ name: string; kind: "file" | "directory" }[]>;
    scan(
      id: string,
      maxDepth?: number,
      skip?: string[],
    ): Promise<
      { rel: string; name: string; dir: string; size: number; mtimeMs: number }[]
    >;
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
  reminders: { sync(list: ReminderItem[], board?: string, label?: string): Promise<number> };
  board: {
    load(id?: string): Promise<string | null>;
    save(json: string, id?: string): Promise<boolean>;
    index(): Promise<string | null>;
    saveIndex(json: string): Promise<boolean>;
    remove(id: string): Promise<boolean>;
  };
}

interface BackupStatus {
  enabled: boolean;
  intervalMin: number;
  intervals: number[];
  sources: { path: string; kind: "file" | "folder"; exists: boolean; files: number; size: number }[];
  lastRun: number;
  lastResult: null | { at: number; sent: number; parts: number; unchanged: number; errors: string[]; bytes: number };
  running: null | { file: string; done: number; total: number };
  telegramReady: boolean;
  nextRun: number;
}

type ReminderRepeat = "none" | "daily" | "weekly" | "spaced";
interface ReminderItem {
  id: string;
  text: string;
  at: number;
  repeat: ReminderRepeat;
  /** extra message text under the title */
  body?: string;
  withImage?: boolean;
  /** send the picture as an untouched file instead of a Telegram photo */
  original?: boolean;
  /** base64 PNG of the box, only when withImage */
  image?: string;
}

interface Window {
  atlas?: AtlasBridge;
}
