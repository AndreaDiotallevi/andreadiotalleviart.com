import { mountSketch } from "../sketches/registry"

type SketchesWindow = Window & { __mountSketchesBound?: boolean }

const cleanups: Array<() => void> = []

const clearSketches = () => {
    while (cleanups.length) {
        cleanups.pop()?.()
    }
}

const boot = () => {
    clearSketches()

    const cells = document.querySelectorAll<HTMLElement>("[data-sketch]")
    cells.forEach(cell => {
        const slug = cell.dataset.sketch
        if (!slug) return

        void mountSketch(slug, cell).then(cleanup => {
            if (!cleanup) return
            if (!cell.isConnected) {
                cleanup()
                return
            }
            cleanups.push(cleanup)
        })
    })
}

export function bootSketches(): void {
    const runtime = window as SketchesWindow
    if (runtime.__mountSketchesBound) return
    runtime.__mountSketchesBound = true

    document.addEventListener("astro:page-load", boot)
    document.addEventListener("astro:before-swap", clearSketches)
}
