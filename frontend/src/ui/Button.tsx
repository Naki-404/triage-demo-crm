import type { ComponentPropsWithRef } from "react";
import { Link, type LinkProps } from "react-router-dom";
import styles from "./Button.module.css";

export type ButtonVariant = "primary" | "secondary" | "quiet" | "danger";
export type ButtonSize = "sm" | "md";

/** Class string for anything that should look like a button (e.g. a download <a>). */
export function buttonClass(variant: ButtonVariant = "secondary", size: ButtonSize = "md", extra?: string): string {
  return [styles.button, styles[variant], styles[size], extra].filter(Boolean).join(" ");
}

export type ButtonProps = ComponentPropsWithRef<"button"> & { variant?: ButtonVariant; size?: ButtonSize; busy?: boolean };

/** Native button; type defaults to "button"; `busy` disables it and sets aria-busy. */
export function Button({ variant = "secondary", size = "md", busy = false, type = "button", className, disabled, ...rest }: ButtonProps) {
  return <button type={type} className={buttonClass(variant, size, className)} disabled={disabled || busy} aria-busy={busy || undefined} {...rest} />;
}

/** Router link styled as a button, for navigation that looks like an action. */
export function ButtonLink({ variant = "secondary", size = "md", className, ...rest }: LinkProps & { variant?: ButtonVariant; size?: ButtonSize }) {
  return <Link className={buttonClass(variant, size, className)} {...rest} />;
}
