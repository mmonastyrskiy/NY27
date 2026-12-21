"use client";

import { useEffect, useState } from "react";

import { formatDateTime } from "@/lib/format";

interface MediaDateProps {
  iso: string;
}

/**
 * Дата медиафайла: первый рендер одинаков на сервере и клиенте (UTC), а после
 * гидрации показываем время в часовом поясе пользователя — без hydration mismatch.
 */
export function MediaDate({ iso }: MediaDateProps) {
  const [text, setText] = useState(() => formatDateTime(iso, { timeZone: "UTC" }));

  useEffect(() => {
    setText(formatDateTime(iso));
  }, [iso]);

  return (
    <time className="media-date" dateTime={iso}>
      {text}
    </time>
  );
}
