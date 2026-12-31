import type { ReactNode } from "react";

/** Phần ít dùng của màn landing: gập sẵn, một dòng mô tả cho biết bên trong có gì. */
export function LandingSection({ children, description, id, title }: { children: ReactNode; description: string; id: string; title: string }) {
  return <details className="admin-post-editor__panel" id={id}>
    <summary><span><strong>{title}</strong><small>{description}</small></span></summary>
    <div className="admin-post-editor__panel-body">{children}</div>
  </details>;
}
