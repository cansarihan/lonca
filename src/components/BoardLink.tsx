"use client";
import Link, { useLinkStatus } from "next/link";
import type { ComponentProps } from "react";

/**
 * A board filter link: navigates in place (the scroll position stays) and, while the new
 * board loads, carries an `.is-pending` marker so CSS can show the choice and dim the list.
 */
export function BoardLink({ children, ...props }: ComponentProps<typeof Link>) {
  return (
    <Link {...props} scroll={false}>
      {children}
      <BoardPending />
    </Link>
  );
}

/** Must sit inside the <Link>: useLinkStatus reads the status of its nearest parent link. */
function BoardPending() {
  const { pending } = useLinkStatus();
  return <span className={pending ? "board-pending is-pending" : "board-pending"} aria-hidden />;
}
