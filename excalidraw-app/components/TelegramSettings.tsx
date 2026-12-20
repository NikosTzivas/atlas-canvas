import { useEffect, useState } from "react";

import { tr, useLang } from "../data/i18n";

type Status = Awaited<ReturnType<NonNullable<Window["atlas"]>["telegram"]["status"]>>;

export const TelegramSettings = ({ onClose }: { onClose: () => void }) => {
  useLang();
  const bridge = window.atlas?.telegram;
  const [status, setStatus] = useState<Status | null>(null);
  const [token, setToken] = useState("");
  const [chatId, setChatId] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    bridge?.status().then((s) => {
      setStatus(s);
      setChatId(s.chatId);
    });
  }, [bridge]);

  const run = async (fn: () => Promise<string | void>) => {
    setBusy(true);
    setMsg(null);
    try {
      const text = await fn();
      if (text) {
        setMsg({ ok: true, text });
      }
    } catch (e: any) {
      setMsg({ ok: false, text: String(e?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, "") });
    } finally {
      setBusy(false);
    }
  };

  if (!bridge) {
    return (
      <div className="tg-settings">
        <p>{tr("Telegram only works inside the desktop app.")}</p>
        <button type="button" onClick={onClose}>{tr("Close")}</button>
      </div>
    );
  }

  return (
    <div className="tg-settings">
      <div className="tg-title">Telegram</div>
      <ol className="tg-steps">
        <li>{tr("In Telegram open @BotFather, write /newbot and copy the token.")}</li>
        <li>{tr("Write /start to your bot.")}</li>
        <li>{tr("Paste the token here, press “Save”, then “Find my chat”.")}</li>
      </ol>

      <label>
        {tr("Bot token")} {status?.configured && <span className="tg-ok">✓ {tr("saved")} {status.botName}</span>}
        <input
          type="password"
          autoComplete="off"
          spellCheck={false}
          placeholder={status?.configured ? tr("(leave empty to keep the current one)") : "123456:ABC…"}
          value={token}
          onChange={(e) => setToken(e.target.value)}
        />
      </label>
      <label>
        Chat ID
        <input
          type="text"
          spellCheck={false}
          placeholder={tr("e.g. 123456789")}
          value={chatId}
          onChange={(e) => setChatId(e.target.value)}
        />
      </label>

      <div className="tg-buttons">
        <button
          type="button"
          className="primary"
          disabled={busy}
          onClick={() =>
            run(async () => {
              const s = await bridge.saveConfig({ token, chatId });
              setStatus(s);
              setToken("");
              return `${tr("Saved")}${s.botName ? " (" + s.botName + ")" : ""}.`;
            })
          }
        >
          {tr("Save")}
        </button>
        <button
          type="button"
          disabled={busy || !status?.configured}
          onClick={() =>
            run(async () => {
              const r = await bridge.detectChat();
              setChatId(r.chatId);
              setStatus(await bridge.status());
              return tr("Found: {name}", { name: r.name || r.chatId });
            })
          }
        >
          {tr("Find my chat")}
        </button>
        <button
          type="button"
          disabled={busy || !status?.configured}
          onClick={() => run(async () => (await bridge.test(), tr("A test message was sent.")))}
        >
          {tr("Test")}
        </button>
        <button type="button" onClick={onClose}>{tr("Close")}</button>
      </div>
      {status && !status.encryptionAvailable && (
        <div className="tg-err">{tr("The Keychain is not available: the token cannot be stored.")}</div>
      )}
      {msg && <div className={msg.ok ? "tg-ok" : "tg-err"}>{msg.text}</div>}
    </div>
  );
};
