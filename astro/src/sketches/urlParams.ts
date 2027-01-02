export type SketchUrlParams = {
    rand?: number
    noise?: number
    w?: number
    h?: number
}

const parsePositiveInt = (value: string | null): number | undefined => {
    if (value == null || value === "") return undefined
    const n = Number.parseInt(value, 10)
    if (!Number.isFinite(n) || n < 1) return undefined
    return n
}

/** Read sketch controls from the current page URL. */
export function readSketchUrlParams(
    search = typeof window !== "undefined" ? window.location.search : "",
): SketchUrlParams {
    const params = new URLSearchParams(
        search.startsWith("?") ? search : `?${search}`,
    )
    return {
        rand: parsePositiveInt(params.get("rand")),
        noise: parsePositiveInt(params.get("noise")),
        w: parsePositiveInt(params.get("w")),
        h: parsePositiveInt(params.get("h")),
    }
}

/**
 * Write sketch controls into the URL without reloading.
 * Pass `null` for a key to remove it; omit a key to leave it unchanged.
 */
export function writeSketchUrlParams(
    next: {
        rand?: number | null
        noise?: number | null
        w?: number | null
        h?: number | null
    },
    options?: { replace?: boolean },
): void {
    if (typeof window === "undefined") return

    const url = new URL(window.location.href)
    const setOrDelete = (key: "rand" | "noise" | "w" | "h", value: number | null | undefined) => {
        if (value === undefined) return
        if (value === null) url.searchParams.delete(key)
        else url.searchParams.set(key, String(value))
    }

    setOrDelete("rand", next.rand)
    setOrDelete("noise", next.noise)
    setOrDelete("w", next.w)
    setOrDelete("h", next.h)

    const method = options?.replace === false ? "pushState" : "replaceState"
    window.history[method]({}, "", url)
}

export const SKETCH_EXPORT_EVENT = "sketch-export"

export type SketchExportDetail = {
    width: number
    height: number
}
