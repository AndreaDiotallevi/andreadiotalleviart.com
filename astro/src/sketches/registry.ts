export type SketchMount = (container: HTMLElement) => () => void

export const sketches = [{ slug: "circles", title: "Circles" }] as const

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
