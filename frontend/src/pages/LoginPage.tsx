import { FormEvent, useState } from "react";
import { api, User } from "../api";
import { ThemeToggle } from "../components/ui";
import { Lang, tr } from "../format";

type Props = {
  onLogin: (user: User) => void;
  lang: Lang;
};

export function LoginPage({ onLogin, lang }: Props) {
  const [username, setUsername] = useState("manager");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await api.login(username, password);
      onLogin(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login">
      <aside className="login-aside">
        <div className="side-brand" style={{ padding: 0 }}>
          <div className="name">Qazaq CRM</div>
          <div className="org">Bilim Academy · {tr(lang, "отдел продаж", "sales desk")}</div>
        </div>
        <h2>{tr(lang, "Клиенты, договоры, рассрочка и оплаты", "Clients, contracts, installments and payments")}</h2>
        <div className="faint">
          {tr(lang, "Рабочее место менеджера учебного центра", "The workplace of an education centre sales manager")}
        </div>
      </aside>
      <div className="login-form">
        <div className="corner"><ThemeToggle lang={lang} /></div>
        <form onSubmit={onSubmit}>
          <div className="k" style={{ fontSize: 12, color: "var(--muted)", marginBottom: 20 }}>
            {tr(lang, "Вход в систему", "Sign in")}
          </div>
          <label className="field">
            <span>{tr(lang, "Логин", "Username")}</span>
            <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" />
          </label>
          <label className="field">
            <span>{tr(lang, "Пароль", "Password")}</span>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
          </label>
          {error && <p className="error">{error}</p>}
          <button className="btn btn-primary" type="submit" disabled={busy}>
            {tr(lang, "Войти", "Sign in")}
          </button>
        </form>
      </div>
    </div>
  );
}
