export type SketchMount = (container: HTMLElement) => () => void

export const sketches = [
    { slug: "genuary2027Day1", title: "Genuary 2027 — Day 1" },
    { slug: "circles", title: "Circles" },
    { slug: "fractals", title: "Fractals" },
    { slug: "delaunay", title: "Delaunay" },
    { slug: "delaunayDual", title: "Delaunay Dual" },
    { slug: "tsp", title: "Travelling Salesman" },
    { slug: "flood", title: "Flood Fill" },
    { slug: "orbit3d", title: "Orbit 3D" },
] as const

const loaders = import.meta.glob<SketchMount>("./definitions/*.ts", {
    import: "mount",
})

export async function mountSketch(
    slug: string,
    container: HTMLElement,
): Promise<(() => void) | null> {
    const loader = loaders[`./definitions/${slug}.ts`]
    if (!loader) return null
    const mount = await loader()
    return mount(container)
}
