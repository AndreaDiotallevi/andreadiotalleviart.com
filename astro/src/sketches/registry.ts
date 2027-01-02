export type SketchMount = (container: HTMLElement) => () => void

export const sketches = [
    { slug: "focusStacks", title: "Focus Stacks" },
    {
        slug: "focusStacks_20270101_2321",
        title: "Focus Stacks v5 (2027-01-01 23:21)",
    },
    {
        slug: "focusStacks_20270101_1832",
        title: "Focus Stacks v4 (2027-01-01 18:32)",
    },
    {
        slug: "focusStacks_20270101_1614",
        title: "Focus Stacks v3 (2027-01-01 16:14)",
    },
    {
        slug: "focusStacks_20270101_1529",
        title: "Focus Stacks v2 (2027-01-01 15:29)",
    },
    {
        slug: "focusStacks_20270101_1515",
        title: "Focus Stacks v1 (2027-01-01 15:15)",
    },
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
