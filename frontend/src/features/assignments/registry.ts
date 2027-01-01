/**
 * Course assignments shown under /assignments. Adding one means one entry here plus one page component
 * (lazy, so the index does not load every assignment page).
 */
import { lazy, type ComponentType, type LazyExoticComponent } from "react";
import { getDl2Results, getDlResults, getMidtermResults } from "../../api/assignments";
import { dl1Progress, type Progress } from "./dl1/tasks";
import { dl2Progress } from "./dl2/results";
import { midtermProgress } from "./midterm/results";

export type Text = { ru: string; en: string };

export type Assignment = {
  /** URL segment: /assignments/<slug>. */
  slug: string;
  /** Short code shown before the title, e.g. "DL-1". */
  code: string;
  /** Course name as it is officially written (not translated). */
  course: string;
  title: Text;
  summary: Text;
  page: LazyExoticComponent<ComponentType<AssignmentPageProps>>;
  /** Progress the assignment can report from the API; omit when it has none. */
  progress?: (signal: AbortSignal) => Promise<Progress>;
};

export type AssignmentPageProps = { assignment: Assignment };

/** A piece of coursework that has a place in the sidebar but has not been issued or saved yet. */
function upcoming(slug: string, code: string, ru: string, en: string): Assignment {
  return {
    slug,
    code,
    course: "Deep Learning in Cybersecurity",
    title: { ru, en },
    summary: { ru: "Результатов пока нет.", en: "No results yet." },
    page: lazy(async () => ({ default: (await import("./UpcomingPage")).UpcomingPage })),
  };
}

export const ASSIGNMENTS: readonly Assignment[] = [
  {
    slug: "dl-1",
    code: "DL-1",
    course: "Deep Learning in Cybersecurity",
    title: {
      ru: "Задание 1: данные без утечек и MLP-детектор вторжений",
      en: "Assignment 1: leakage-free data preparation and MLP intrusion detection",
    },
    summary: {
      ru: "CIC-IDS2017, бинарная задача BENIGN против атаки: аудит данных, сплиты без утечек, базовые модели, MLP на PyTorch, оценка на тесте и эксперимент с утечкой.",
      en: "CIC-IDS2017, binary BENIGN versus attack: data audit, leakage-free splits, baselines, an MLP in PyTorch, test evaluation and a leakage experiment.",
    },
    page: lazy(async () => ({ default: (await import("./dl1/Dl1Page")).Dl1Page })),
    progress: async (signal) => dl1Progress(await getDlResults({ signal })),
  },
  {
    slug: "dl-2",
    code: "DL-2",
    course: "Deep Learning in Cybersecurity",
    title: {
      ru: "Задание 2: CNN для фишинговых URL и LSTM для аномалий в логах",
      en: "Assignment 2: a CNN for phishing URLs and an LSTM for log anomalies",
    },
    summary: {
      ru: "PhiUSIIL и HDFS_v1: разбиение по доменам и блокам, символьная CNN, рекуррентная модель, сравнение с простыми базовыми моделями и проверка порядка событий.",
      en: "PhiUSIIL and HDFS_v1: splits by domain and by block, a character CNN, a recurrent model, simple baselines and an event order test.",
    },
    page: lazy(async () => ({ default: (await import("./dl2/Dl2Page")).Dl2Page })),
    progress: async (signal) => dl2Progress(await getDl2Results({ signal })),
  },
  upcoming("dl-3", "DL-3", "Задание 3", "Assignment 3"),
  {
    slug: "dl-midterm",
    code: "MID",
    course: "Deep Learning in Cybersecurity",
    title: {
      ru: "Mid term: фишинг на незнакомых доменах",
      en: "Midterm: phishing on unseen domains",
    },
    summary: {
      ru: "PhiUSIIL без подсказок формата: очистка, разбиение по доменам, две базовые модели (TF-IDF с логистической регрессией и MLP) и проверка утечки.",
      en: "PhiUSIIL without its format shortcuts: cleaning, a split by domain, two baselines (TF-IDF with logistic regression, and an MLP) and a leakage audit.",
    },
    page: lazy(async () => ({ default: (await import("./midterm/MidtermPage")).MidtermPage })),
    progress: async (signal) => midtermProgress((await getMidtermResults({ signal })).results),
  },
  upcoming("dl-endterm", "END", "End term", "End term"),
];

export function findAssignment(slug: string | undefined): Assignment | undefined {
  return ASSIGNMENTS.find((a) => a.slug === slug);
}
