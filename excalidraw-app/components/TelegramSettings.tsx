import { useEffect, useState } from "react";

type Status = Awaited<ReturnType<NonNullable<Window["atlas"]>["telegram"]["status"]>>;

export const TelegramSettings = ({ onClose }: { onClose: () => void }) => {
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
        <p>Το Telegram δουλεύει μόνο μέσα στην εφαρμογή Mac (Atlas Canvas.app).</p>
        <button type="button" onClick={onClose}>Κλείσιμο</button>
      </div>
    );
  }

  return (
    <div className="tg-settings">
      <div className="tg-title">Telegram</div>
      <ol className="tg-steps">
        <li>Στο Telegram άνοιξε το <b>@BotFather</b>, γράψε <code>/newbot</code> και αντίγραψε το token.</li>
        <li>Γράψε <code>/start</code> στο bot σου.</li>
        <li>Βάλε εδώ το token και πάτα «Αποθήκευση», μετά «Βρες το chat μου».</li>
      </ol>

      <label>
        Token του bot {status?.configured && <span className="tg-ok">✓ αποθηκευμένο {status.botName}</span>}
        <input
          type="password"
          autoComplete="off"
          spellCheck={false}
          placeholder={status?.configured ? "(άφησέ το κενό για να μείνει το ίδιο)" : "123456:ABC…"}
          value={token}
          onChange={(e) => setToken(e.target.value)}
        />
      </label>
      <label>
        Chat ID
        <input
          type="text"
          spellCheck={false}
          placeholder="π.χ. 123456789"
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
              return `Αποθηκεύτηκε${s.botName ? " (" + s.botName + ")" : ""}.`;
            })
          }
        >
          Αποθήκευση
        </button>
        <button
          type="button"
          disabled={busy || !status?.configured}
          onClick={() =>
            run(async () => {
              const r = await bridge.detectChat();
              setChatId(r.chatId);
              setStatus(await bridge.status());
              return `Βρέθηκε: ${r.name || r.chatId}`;
            })
          }
        >
          Βρες το chat μου
        </button>
        <button
          type="button"
          disabled={busy || !status?.configured}
          onClick={() => run(async () => (await bridge.test(), "Στάλθηκε δοκιμαστικό μήνυμα."))}
        >
          Δοκιμή
        </button>
        <button type="button" onClick={onClose}>Κλείσιμο</button>
      </div>
      {status && !status.encryptionAvailable && (
        <div className="tg-err">Το Keychain δεν είναι διαθέσιμο: το token δεν μπορεί να αποθηκευτεί.</div>
      )}
      {msg && <div className={msg.ok ? "tg-ok" : "tg-err"}>{msg.text}</div>}
    </div>
  );
};
