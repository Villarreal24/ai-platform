"use client";

import createCache from "@emotion/cache";
import { CacheProvider } from "@emotion/react";
import { useServerInsertedHTML } from "next/navigation";
import { useState } from "react";

/**
 * Emotion Cache Provider para Next.js App Router.
 *
 * Emotion no tiene soporte nativo completo en App Router (SSR streaming).
 * Este provider usa `useServerInsertedHTML` para inyectar los estilos de
 * Emotion en el <head> durante el SSR, de modo que cuando React hidrata el
 * cliente los estilos ya están presentes y no hay mismatch.
 *
 * Patrón documentado en:
 * https://nextjs.org/docs/app/guides/css-in-js (styled-components pattern)
 * Adaptado para Emotion siguiendo el issue: https://github.com/emotion-js/emotion/issues/2928
 */
export function EmotionCacheProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [{ cache, flush }] = useState(() => {
    const cache = createCache({ key: "css" });

    // Modo compatibilidad: evita que emotion genere <Insertion> sobre <style>
    // (que es lo que causa el mismatch server/client)
    cache.compat = true;

    // Monkey-patch insert para trackear qué estilos se generaron durante SSR
    const prevInsert = cache.insert.bind(cache);
    const inserted: string[] = [];

    cache.insert = (...args: Parameters<typeof prevInsert>) => {
      const serialized = args[1];
      if (cache.inserted[serialized.name] === undefined) {
        inserted.push(serialized.name);
      }
      return prevInsert(...args);
    };

    const flush = () => {
      const prev = [...inserted];
      inserted.length = 0;
      return prev;
    };

    return { cache, flush };
  });

  // Inyecta los estilos recolectados en el <head> durante SSR/streaming
  useServerInsertedHTML(() => {
    const names = flush();
    if (names.length === 0) return null;

    const styles = names.map((n) => cache.inserted[n]).join("");
    return (
      <style
        key={cache.key}
        data-emotion={`${cache.key} ${names.join(" ")}`}
        // biome-ignore lint: necesario para inyección SSR de emotion
        dangerouslySetInnerHTML={{ __html: styles }}
      />
    );
  });

  return <CacheProvider value={cache}>{children}</CacheProvider>;
}
