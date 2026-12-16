import type { ReactNode, SyntheticEvent } from "react";

type AdminPopoverProps = {
  children: ReactNode;
  className: string;
  label: string;
  trigger: ReactNode;
  onToggle?: (event: SyntheticEvent<HTMLDetailsElement>) => void;
};

export function AdminPopover({ children, className, label, trigger, onToggle }: AdminPopoverProps) {
  return (
    <details className={`admin-popover ${className}`} onToggle={onToggle}>
      <summary aria-label={label}>{trigger}</summary>
      {children}
    </details>
  );
}
