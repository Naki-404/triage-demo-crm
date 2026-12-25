/**
 * /clients/:id: profile (edit AM), tax status (clients.tax only, on demand), stats and tabs
 * Contracts / Enrollments / Notes / Documents / Tasks. The active tab lives in ?tab=; a tab's data is
 * requested the first time the tab is opened and kept afterwards (no refetch on every switch, no polling).
 */
import { useMemo, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { listClientContracts, listClientEnrollments, listCourses } from "../../api/commerce";
import { getClient } from "../../api/customers";
import { listDocuments } from "../../api/documents";
import { listNotes } from "../../api/notes";
import { listTasks } from "../../api/tasks";
import type { Client, Enrollment } from "../../api/types";
import { listUserDirectory } from "../../api/users";
import { NotFound } from "../../app/NotFound";
import { useSession, useT } from "../../app/session";
import { num, shortDate, toNumber } from "../../lib/format";
import { positiveInt } from "../../lib/params";
import { useResource } from "../../lib/useResource";
import { Button, DataState, Money, PageHeader, Stat, StatRow, Tabs, useToast } from "../../ui";
import styles from "./clients.module.css";
import { ContractCreateDialog, type ContractCreated } from "./components/ContractCreateDialog";
import { ContractsPanel } from "./components/ContractsPanel";
import { DocumentsPanel } from "./components/DocumentsPanel";
import { EnrollDialog } from "./components/EnrollDialog";
import { EnrollmentsPanel } from "./components/EnrollmentsPanel";
import { NotesPanel } from "./components/NotesPanel";
import { ProfilePanel } from "./components/ProfilePanel";
import { TasksPanel } from "./components/TasksPanel";
import { TaxPanel } from "./components/TaxPanel";
import { unbilled } from "./labels";

const TABS = ["contracts", "enrollments", "notes", "documents", "tasks"] as const;
type TabId = (typeof TABS)[number];

function isTab(value: string | null): value is TabId {
  return (TABS as readonly (string | null)[]).includes(value);
}

export function ClientCardPage() {
  const clientId = positiveInt(useParams().id);
  // A malformed id never reaches the API.
  if (clientId === null) return <NotFound />;
  return <ClientCard key={clientId} clientId={clientId} />;
}

function ClientCard({ clientId }: { clientId: number }) {
  const t = useT();
  const client = useResource((signal) => getClient(clientId, { signal }), [clientId]);
  return (
    <DataState resource={client} loadingLabel={t("Загрузка карточки клиента", "Loading the client card")}>
      {(data) => <ClientCardBody client={data} reloadClient={client.reload} />}
    </DataState>
  );
}

function ClientCardBody({ client, reloadClient }: { client: Client; reloadClient: () => void }) {
  const { lang, can } = useSession();
  const t = useT();
  const toast = useToast();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tabParam = params.get("tab");
  const tab: TabId = isTab(tabParam) ? tabParam : "contracts";
  const [visited, setVisited] = useState<ReadonlySet<TabId>>(() => new Set([tab]));
  const [dialog, setDialog] = useState<"enroll" | "contract" | null>(null);
  const id = client.id;
  // A tab reached through the URL (back / forward) counts as visited too; adjusting state during render is the React way.
  if (!visited.has(tab)) setVisited(new Set([...visited, tab]));
  const seen = (x: TabId) => tab === x || visited.has(x);

  // Contracts and enrollments feed the stats and the header actions, so they load with the card.
  const contracts = useResource((signal) => listClientContracts(id, { signal }), [id]);
  const enrollments = useResource((signal) => listClientEnrollments(id, { signal }), [id]);
  const courses = useResource((signal) => listCourses({ signal }, true), []); // withdrawn too: past enrollments need their names
  const notes = useResource((signal) => listNotes(id, { signal }), [id], seen("notes"));
  const documents = useResource((signal) => listDocuments(id, { signal }), [id], seen("documents"));
  const tasks = useResource((signal) => listTasks({ scope: "all", client_id: id }, { signal }), [id], seen("tasks") && can("tasks.read"));
  const directory = useResource((signal) => listUserDirectory({ signal }), [], seen("notes") || seen("documents"));

  const courseById = useMemo(() => new Map((courses.data ?? []).map((c) => [c.id, c])), [courses.data]);
  const userName = useMemo(() => {
    const byId = new Map((directory.data ?? []).map((u) => [u.id, u.full_name || u.username]));
    return (userId: number) => byId.get(userId) ?? null;
  }, [directory.data]);

  const contractList = contracts.data ?? [];
  const enrollmentList = enrollments.data ?? [];
  const open = unbilled(enrollmentList);
  const activeCount = contractList.filter((c) => c.status === "active").length;
  const contractsTotal = contractList.reduce((sum, c) => sum + toNumber(c.total_kzt), 0);

  function selectTab(next: string) {
    if (!isTab(next)) return;
    const p = new URLSearchParams(params);
    if (next === "contracts") p.delete("tab");
    else p.set("tab", next);
    setParams(p, { replace: true });
  }

  function onEnrolled(rows: Enrollment[]) {
    setDialog(null);
    toast({ tone: "ok", text: rows.length > 1 ? t(`Записан на ${rows.length} курса`, `Enrolled in ${rows.length} courses`) : t("Записан на курс", "Enrolled") });
    enrollments.reload();
    selectTab("enrollments");
  }

  function onContractCreated({ contract, planError }: ContractCreated) {
    setDialog(null);
    if (planError) {
      toast({
        tone: "error",
        text: t(
          `Договор ${contract.number} создан, но график платежей не построен: ${planError.detail}`,
          `Contract ${contract.number} was created, but the installment plan failed: ${planError.detail}`,
        ),
        requestId: planError.requestId,
      });
    } else {
      toast({ tone: "ok", text: t(`Договор ${contract.number} оформлен`, `Contract ${contract.number} created`) });
    }
    navigate(`/contracts/${contract.id}`);
  }

  const count = (n: number | undefined) => (n === undefined ? "" : ` · ${num(n)}`);
  const tabs = [
    { id: "contracts", label: `${t("Договоры", "Contracts")}${count(contracts.data?.length)}`, panel: <ContractsPanel contracts={contracts} /> },
    {
      id: "enrollments",
      label: `${t("Записи на курсы", "Enrollments")}${count(enrollments.data?.length)}`,
      panel: <EnrollmentsPanel enrollments={enrollments} courseById={courseById} clientName={client.name} />,
    },
    { id: "notes", label: `${t("Заметки", "Notes")}${count(notes.data?.length)}`, panel: <NotesPanel clientId={id} notes={notes} authorName={userName} /> },
    {
      id: "documents",
      label: `${t("Документы", "Documents")}${count(documents.data?.length)}`,
      panel: <DocumentsPanel clientId={id} documents={documents} authorName={userName} />,
    },
    ...(can("tasks.read") ? [{ id: "tasks", label: `${t("Задачи", "Tasks")}${count(tasks.data?.length)}`, panel: <TasksPanel tasks={tasks} /> }] : []),
  ];

  return (
    <>
      <PageHeader
        back={{ to: "/clients", label: t("Клиенты", "Clients") }}
        title={client.name}
        meta={`${t("Клиент с", "Client since")} ${shortDate(client.created_at, lang)}`}
        actions={
          can("clients.write") && (
            <>
              <Button onClick={() => setDialog("enroll")} disabled={courses.status !== "ok"}>
                {t("Записать на курс", "Enroll")}
              </Button>
              <Button
                variant="primary"
                onClick={() => setDialog("contract")}
                disabled={open.length === 0}
                title={open.length === 0 ? t("Сначала запишите клиента на курс", "Enroll the client first") : undefined}
              >
                {t("Оформить договор", "New contract")}
              </Button>
            </>
          )
        }
      />

      <div className={styles.summary}>
        <StatRow>
          <Stat
            label={t("Договоры", "Contracts")}
            value={contracts.data ? num(contractList.length) : "—"}
            note={contracts.data ? t(`${num(activeCount)} активных`, `${num(activeCount)} active`) : undefined}
          />
          <Stat label={t("Сумма договоров", "Contracts total")} value={contracts.data ? <Money value={contractsTotal} emphasis={contractsTotal > 0} /> : "—"} />
          <Stat
            label={t("Записи на курсы", "Enrollments")}
            value={enrollments.data ? num(enrollmentList.length) : "—"}
            note={enrollments.data ? t(`${num(open.length)} без договора`, `${num(open.length)} not billed`) : undefined}
          />
        </StatRow>
      </div>

      <div className={styles.layout}>
        <Tabs label={t("Разделы карточки клиента", "Client card sections")} tabs={tabs} active={tab} onChange={selectTab} />
        <aside className={styles.rail} aria-label={t("Профиль клиента", "Client profile")}>
          <ProfilePanel client={client} onSaved={reloadClient} />
          {can("clients.tax") && <TaxPanel clientId={id} />}
        </aside>
      </div>

      {can("clients.write") && (
        <>
          <EnrollDialog open={dialog === "enroll"} clientId={id} courses={courses.data ?? []} onClose={() => setDialog(null)} onEnrolled={onEnrolled} />
          <ContractCreateDialog
            open={dialog === "contract"}
            clientId={id}
            unbilled={open}
            courseById={courseById}
            onClose={() => setDialog(null)}
            onCreated={onContractCreated}
          />
        </>
      )}
    </>
  );
}
