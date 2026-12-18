import { useEffect, useState } from "react";
import { Navigate, NavLink, Route, Routes } from "react-router-dom";
import { api, User } from "./api";
import { Lang, tr } from "./format";
import { ThemeToggle } from "./components/ui";
import { LoginPage } from "./pages/LoginPage";
import { DashboardPage } from "./pages/DashboardPage";
import { ClientsPage } from "./pages/ClientsPage";
import { ClientCardPage } from "./pages/ClientCardPage";
import { ContractsPage } from "./pages/ContractsPage";
import { ContractPage } from "./pages/ContractPage";
import { PaymentsPage } from "./pages/PaymentsPage";
import { CoursesPage } from "./pages/CoursesPage";
import { StandPage } from "./pages/StandPage";
import { DeepLearningPage } from "./pages/DeepLearningPage";

const ROLE_LABEL: Record<string, [string, string]> = {
  admin: ["Администратор", "Administrator"],
  manager: ["Менеджер", "Manager"],
  viewer: ["Наблюдатель", "Viewer"],
};

type NavSection = { ru: string; en: string; items: { to: string; ru: string; en: string }[] };

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [standUi, setStandUi] = useState(false);
  const [lang, setLang] = useState<Lang>("ru");

  useEffect(() => {
    Promise.all([api.me().catch(() => null), api.standPublic().catch(() => ({ stand_ui: false }))])
      .then(([me, stand]) => {
        setUser(me);
        setStandUi(Boolean(stand && "stand_ui" in stand && stand.stand_ui));
      })
      .finally(() => setReady(true));
  }, []);

  if (!ready) {
    return (
      <div className="login">
        <div className="login-form">
          <div style={{ width: "100%", maxWidth: 300 }}>
            <div className="side-brand" style={{ padding: 0 }}>
              <div className="name">Qazaq CRM</div>
            </div>
            <p className="faint" style={{ marginTop: 12 }}>{tr(lang, "Загрузка", "Loading")}</p>
          </div>
        </div>
      </div>
    );
  }

  if (!user) {
    return <LoginPage lang={lang} onLogin={setUser} />;
  }

  const canWrite = user.role === "admin" || user.role === "manager";
  const sections: NavSection[] = [
    {
      ru: "Работа", en: "Desk",
      items: [
        { to: "/", ru: "Обзор", en: "Overview" },
        { to: "/clients", ru: "Клиенты", en: "Clients" },
        { to: "/contracts", ru: "Договоры", en: "Contracts" },
        { to: "/payments", ru: "Оплаты", en: "Payments" },
      ],
    },
    { ru: "Справочники", en: "Reference", items: [{ to: "/courses", ru: "Курсы и пакеты", en: "Courses and packages" }] },
    { ru: "Учёба", en: "Study", items: [{ to: "/deep-learning", ru: "Deep Learning", en: "Deep Learning" }] },
  ];
  if (standUi && user.role === "admin") {
    sections.push({ ru: "Служебное", en: "Service", items: [{ to: "/stand", ru: "Стенд", en: "Stand" }] });
  }
  const role = ROLE_LABEL[user.role] ?? [user.role, user.role];

  return (
    <div className="app">
      <nav className="side">
        <div className="side-brand">
          <div className="name">Qazaq CRM</div>
          <div className="org">Bilim Academy · {tr(lang, "отдел продаж", "sales desk")}</div>
        </div>
        {sections.map((section) => (
          <div key={section.ru}>
            <div className="side-group">{tr(lang, section.ru, section.en)}</div>
            {section.items.map(({ to, ru, en }) => (
              <NavLink key={to} to={to} end={to === "/"} className={({ isActive }) => `side-link${isActive ? " on" : ""}`}>
                {tr(lang, ru, en)}
              </NavLink>
            ))}
          </div>
        ))}
        <div className="side-foot">
          <div className="who">{user.username}</div>
          <div className="role">{tr(lang, role[0], role[1])}</div>
          <div className="row">
            <ThemeToggle lang={lang} />
            <button className="btn btn-sm btn-quiet" type="button" onClick={() => setLang(lang === "ru" ? "en" : "ru")}>
              {lang === "ru" ? "English" : "Русский"}
            </button>
            <button
              className="btn btn-sm btn-quiet"
              type="button"
              onClick={async () => {
                await api.logout();
                setUser(null);
              }}
            >
              {tr(lang, "Выйти", "Log out")}
            </button>
          </div>
        </div>
      </nav>
      <main className="sheet">
        <Routes>
          <Route path="/" element={<DashboardPage lang={lang} />} />
          <Route path="/clients" element={<ClientsPage lang={lang} canWrite={canWrite} />} />
          <Route path="/clients/:id" element={<ClientCardPage lang={lang} canWrite={canWrite} />} />
          <Route path="/contracts" element={<ContractsPage lang={lang} />} />
          <Route path="/contracts/:id" element={<ContractPage lang={lang} canWrite={canWrite} />} />
          <Route path="/payments" element={<PaymentsPage lang={lang} />} />
          <Route path="/courses" element={<CoursesPage lang={lang} />} />
          <Route path="/deep-learning" element={<DeepLearningPage lang={lang} />} />
          <Route
            path="/stand"
            element={standUi && user.role === "admin" ? <StandPage lang={lang} /> : <Navigate to="/" replace />}
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  );
}
