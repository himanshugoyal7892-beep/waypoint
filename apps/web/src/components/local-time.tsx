"use client";

import * as React from "react";

/**
 * A date/time shown in the viewer's own time zone (the server renders in UTC). Renders the
 * UTC text first, then the local one after hydration.
 */
export function LocalTime({
  iso,
  style = "datetime",
  className,
}: {
  iso: string;
  style?: "datetime" | "time" | "date";
  className?: string;
}) {
  const fmt = React.useCallback(
    (tz?: string) =>
      new Date(iso).toLocaleString("en-GB", {
        ...(style !== "time" ? { day: "numeric", month: "short" } : {}),
        ...(style !== "date" ? { hour: "2-digit", minute: "2-digit" } : {}),
        ...(tz ? { timeZone: tz } : {}),
      }),
    [iso, style],
  );
  const [text, setText] = React.useState(() => fmt("UTC"));
  React.useEffect(() => setText(fmt()), [fmt]);
  return (
    <time dateTime={iso} className={className} suppressHydrationWarning>
      {text}
    </time>
  );
}
