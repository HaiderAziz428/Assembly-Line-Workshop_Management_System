import { createElement, Fragment, type ReactNode } from "react";

/**
 * A translated sentence with an element inside it. Translating the sentence
 * whole, rather than the pieces around a link or a bold number, lets Urdu put
 * it where Urdu grammar needs it.
 *
 *   rich(t("Nothing matches {0}."), <b>{query}</b>)
 */
export function rich(template: string, ...nodes: ReactNode[]): ReactNode {
  const parts = template.split(/\{(\d+)\}/);
  return createElement(
    Fragment,
    null,
    ...parts.map((part, i) => (i % 2 === 1 ? nodes[Number(part)] : part)),
  );
}
