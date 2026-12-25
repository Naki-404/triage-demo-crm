/**
 * Catches a render error or a failed lazy page import below it, so one broken screen does not blank the
 * whole app. The Shell keeps working; the boundary is keyed by pathname, so navigating away resets it.
 */
import { Component, type ErrorInfo, type ReactNode } from "react";
import { Button } from "../ui";
import styles from "./ErrorBoundary.module.css";

type Text = { title: string; body: string; chunk: string; reload: string; details: string };

type Props = { children: ReactNode; text: Text };
type State = { error: Error | null };

/** A lazy route whose chunk is gone (a new deploy) fails with one of these messages, depending on the browser. */
export function isChunkLoadError(error: Error): boolean {
  return /dynamically imported module|Importing a module script failed|error loading dynamically imported module|Loading chunk/i.test(
    error.message,
  );
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: unknown): State {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("Screen failed to render", error, info.componentStack);
  }

  render(): ReactNode {
    const { error } = this.state;
    if (!error) return this.props.children;
    const { text } = this.props;
    return (
      <section className={styles.box} role="alert" aria-labelledby="screen-error-title">
        <h1 id="screen-error-title" tabIndex={-1} className={styles.title}>
          {text.title}
        </h1>
        <p className={styles.body}>{isChunkLoadError(error) ? text.chunk : text.body}</p>
        <p className={styles.details}>
          <span className={styles.label}>{text.details}:</span> <code>{error.message || error.name}</code>
        </p>
        <Button variant="primary" onClick={() => window.location.reload()}>
          {text.reload}
        </Button>
      </section>
    );
  }
}
