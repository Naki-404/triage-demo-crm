/**
 * Lead card (/leads/:id): details, stage change, edit, convert to client and delete (AM).
 * A manager asking for someone else's lead gets 404 from the backend, shown as an error with its request id.
 */
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { listCourses } from "../../api/commerce";
import { deleteLead, getLead, listLeadSources } from "../../api/leads";
import type { Lead } from "../../api/types";
import { listUserDirectory } from "../../api/users";
import { useSession, useT } from "../../app/session";
import { dateTime, phone } from "../../lib/format";
import { positiveInt } from "../../lib/params";
import { useResource, type ResourceHandle } from "../../lib/useResource";
import { Button, ButtonLink, ConfirmDialog, DataState, PageHeader, Section, useToast } from "../../ui";
import { ConvertLeadDialog } from "./components/ConvertLeadDialog";
import { LeadFormDialog } from "./components/LeadFormDialog";
import { StageControl } from "./components/StageControl";
import { nameIndex } from "./leadModel";
import styles from "./leads.module.css";

type DialogName = "edit" | "convert" | "delete" | null;

export function LeadPage() {
  const leadId = positiveInt(useParams().id);
  const t = useT();
  const [override, setOverride] = useState<Lead | null>(null);
  const resource = useResource((signal) => getLead(leadId ?? 0, { signal }), [leadId], leadId !== null);

  if (leadId === null) {
    return (
      <>
        <PageHeader title={t("Лид не найден", "Lead not found")} back={{ to: "/leads", label: t("Лиды", "Leads") }} />
        <p className="q-muted">{t("В адресе нет номера лида.", "The address has no lead number.")}</p>
      </>
    );
  }

  // a lead saved on this page replaces the loaded one until the next navigation
  const current: ResourceHandle<Lead> =
    override && override.id === leadId ? { status: "ok", data: override, reload: resource.reload } : resource;
  return (
    <DataState resource={current} loadingLabel={t("Загрузка лида", "Loading the lead")}>
      {(lead) => <LeadView key={lead.id} lead={lead} onSaved={setOverride} />}
    </DataState>
  );
}

function LeadView({ lead, onSaved }: { lead: Lead; onSaved: (lead: Lead) => void }) {
  const { lang, can } = useSession();
  const t = useT();
  const toast = useToast();
  const navigate = useNavigate();
  const [dialog, setDialog] = useState<DialogName>(null);
  const canWrite = can("leads.write");
  const directory = useResource((signal) => listUserDirectory({ signal }), []);
  const courses = useResource((signal) => listCourses({ signal }, true), [], lead.course_id !== null);
  const sources = useResource((signal) => listLeadSources({ signal }), [], canWrite && dialog === "edit");
  const owner = nameIndex(directory.status === "ok" ? directory.data : []).get(lead.owner_id);
  const course = courses.status === "ok" ? courses.data.find((c) => c.id === lead.course_id) : undefined;
  const converted = lead.client_id !== null;

  return (
    <>
      <PageHeader
        title={lead.name}
        back={{ to: "/leads", label: t("Лиды", "Leads") }}
        meta={t(`Лид #${lead.id} · создан ${dateTime(lead.created_at, lang)} · изменён ${dateTime(lead.updated_at, lang)}`,
          `Lead #${lead.id} · created ${dateTime(lead.created_at, lang)} · changed ${dateTime(lead.updated_at, lang)}`)}
        actions={
          canWrite ? (
            <>
              {!converted && (
                <Button variant="danger" onClick={() => setDialog("delete")}>
                  {t("Удалить", "Delete")}
                </Button>
              )}
              <Button onClick={() => setDialog("edit")}>{t("Изменить", "Edit")}</Button>
              {!converted && (
                <Button variant="primary" onClick={() => setDialog("convert")}>
                  {t("Перевести в клиенты", "Convert to client")}
                </Button>
              )}
            </>
          ) : undefined
        }
      />

      {converted && (
        <div className={styles.converted} role="note">
          <p>{t("Лид переведён в клиенты и остаётся в стадии «Клиент».", "This lead became a client and stays “Won”.")}</p>
          <ButtonLink to={`/clients/${lead.client_id}`} variant="secondary">
            {t("Открыть карточку клиента", "Open the client card")} #{lead.client_id}
          </ButtonLink>
        </div>
      )}

      <div className={styles.detail}>
        <Section title={t("Контакты и источник", "Contact and source")}>
          <dl className={styles.facts}>
            <div>
              <dt>{t("Телефон", "Phone")}</dt>
              <dd className="q-num">{lead.phone ? <a href={`tel:${lead.phone}`}>{phone(lead.phone)}</a> : "—"}</dd>
            </div>
            <div>
              <dt>Email</dt>
              <dd>{lead.email ? <a href={`mailto:${lead.email}`}>{lead.email}</a> : "—"}</dd>
            </div>
            <div>
              <dt>{t("Источник", "Source")}</dt>
              <dd>
                <Link to={`/leads?source=${encodeURIComponent(lead.source)}`}>{lead.source}</Link>
              </dd>
            </div>
            <div>
              <dt>{t("Курс", "Course")}</dt>
              <dd>{lead.course_id === null ? "—" : course ? `${course.code} · ${course.title}` : `#${lead.course_id}`}</dd>
            </div>
            <div>
              <dt>{t("Ответственный", "Owner")}</dt>
              <dd>{owner ?? `#${lead.owner_id}`}</dd>
            </div>
          </dl>
          <div className={styles.comment}>
            <h3 className={styles.subTitle}>{t("Комментарий", "Comment")}</h3>
            {lead.comment ? <p className={styles.commentBody}>{lead.comment}</p> : <p className="q-muted">{t("Без комментария", "No comment")}</p>}
          </div>
        </Section>

        <Section title={t("Стадия", "Stage")}>
          <StageControl lead={lead} onChanged={onSaved} />
          {converted && canWrite && (
            <p className={styles.note}>{t("Переведённый лид нельзя вернуть на другую стадию или удалить.", "A converted lead cannot move to another stage or be deleted.")}</p>
          )}
        </Section>
      </div>

      {canWrite && (
        <>
          <LeadFormDialog
            open={dialog === "edit"}
            lead={lead}
            sources={sources.status === "ok" ? sources.data : []}
            onClose={() => setDialog(null)}
            onSaved={(saved) => {
              setDialog(null);
              onSaved(saved);
              toast({ tone: "ok", text: t("Лид сохранён", "Lead saved") });
            }}
          />
          <ConvertLeadDialog
            open={dialog === "convert"}
            lead={lead}
            onClose={() => setDialog(null)}
            onConverted={(saved) => {
              setDialog(null);
              onSaved(saved);
              toast({ tone: "ok", text: t(`Создан клиент #${saved.client_id ?? ""}`, `Client #${saved.client_id ?? ""} created`) });
            }}
          />
          <ConfirmDialog
            open={dialog === "delete"}
            title={t("Удалить лид", "Delete the lead")}
            description={t(`Лид «${lead.name}» будет удалён без возможности восстановления.`, `The lead “${lead.name}” will be deleted for good.`)}
            confirmLabel={t("Удалить", "Delete")}
            onClose={() => setDialog(null)}
            onConfirm={() => deleteLead(lead.id)}
            onDone={() => {
              setDialog(null);
              toast({ tone: "ok", text: t("Лид удалён", "Lead deleted") });
              navigate("/leads");
            }}
          />
        </>
      )}
    </>
  );
}
