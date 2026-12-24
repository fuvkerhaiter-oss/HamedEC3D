"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ComponentProps } from "react";

/**
 * Use this instead of next/link. The plain Link loads every linked page in advance as soon as the link is on screen: the
 * menu and footer alone cost 15 to 20 server calls per page view. This one loads a page in advance only when the
 * visitor points at the link, touches it or tabs to it, which still makes the click feel instant.
 */
export default function SmartLink({ prefetch, onPointerEnter, onPointerLeave, onTouchStart, onFocus, ...rest }: ComponentProps<typeof Link>) {
  const [wanted, setWanted] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  /** A short pause, so moving the mouse across a row of links loads nothing. */
  const soon = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setWanted(true), 80);
  };
  return (
    <Link
      {...rest}
      prefetch={prefetch ?? (wanted ? null : false)}
      onPointerEnter={(e) => (soon(), onPointerEnter?.(e))}
      onPointerLeave={(e) => (clearTimeout(timer.current), onPointerLeave?.(e))}
      onTouchStart={(e) => (setWanted(true), onTouchStart?.(e))}
      onFocus={(e) => (soon(), onFocus?.(e))}
    />
  );
}
