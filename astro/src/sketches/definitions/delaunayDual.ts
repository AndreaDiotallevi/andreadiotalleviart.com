import p5 from "p5"

type Point = { x: number; y: number }
type Triangle = [Point, Point, Point]
type Edge = [Point, Point]

const pointKey = (p: Point): string => `${p.x.toFixed(3)},${p.y.toFixed(3)}`

const edgeKey = (edge: Edge): string => {
    const a = pointKey(edge[0])
    const b = pointKey(edge[1])
    return a < b ? `${a}|${b}` : `${b}|${a}`
}

const circumcircle = (t: Triangle) => {
    const [a, b, c] = t
    const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y))
    if (Math.abs(d) < 1e-9) {
        return { x: a.x, y: a.y, r2: Number.POSITIVE_INFINITY }
    }

    const a2 = a.x * a.x + a.y * a.y
    const b2 = b.x * b.x + b.y * b.y
    const c2 = c.x * c.x + c.y * c.y
    const x = (a2 * (b.y - c.y) + b2 * (c.y - a.y) + c2 * (a.y - b.y)) / d
    const y = (a2 * (c.x - b.x) + b2 * (a.x - c.x) + c2 * (b.x - a.x)) / d
    const r2 = (x - a.x) ** 2 + (y - a.y) ** 2
    return { x, y, r2 }
}

const centroid = (t: Triangle): Point => ({
    x: (t[0].x + t[1].x + t[2].x) / 3,
    y: (t[0].y + t[1].y + t[2].y) / 3,
})

/** Bowyer–Watson Delaunay triangulation of a point set. */
const delaunay = (points: Point[], width: number, height: number): Triangle[] => {
    const margin = Math.max(width, height) * 2
    const superTriangle: Triangle = [
        { x: -margin, y: -margin },
        { x: width * 0.5, y: height + margin * 2 },
        { x: width + margin, y: -margin },
    ]

    let triangles: Triangle[] = [superTriangle]

    for (const point of points) {
        const bad: Triangle[] = []
        for (const triangle of triangles) {
            const circle = circumcircle(triangle)
            const dx = point.x - circle.x
            const dy = point.y - circle.y
            if (dx * dx + dy * dy <= circle.r2) bad.push(triangle)
        }

        const edgeCounts = new Map<string, Edge>()
        const seen = new Map<string, number>()
        for (const triangle of bad) {
            const edges: Edge[] = [
                [triangle[0], triangle[1]],
                [triangle[1], triangle[2]],
                [triangle[2], triangle[0]],
            ]
            for (const edge of edges) {
                const key = edgeKey(edge)
                seen.set(key, (seen.get(key) || 0) + 1)
                edgeCounts.set(key, edge)
            }
        }

        const polygon: Edge[] = []
        for (const [key, edge] of edgeCounts) {
            if (seen.get(key) === 1) polygon.push(edge)
        }

        triangles = triangles.filter(triangle => !bad.includes(triangle))
        for (const [a, b] of polygon) {
            triangles.push([a, b, point])
        }
    }

    const superKeys = new Set(superTriangle.map(pointKey))
    return triangles.filter(
        triangle => !triangle.some(point => superKeys.has(pointKey(point))),
    )
}

/**
 * Still dual Delaunay: base triangulation, then a second mesh built from
 * the centroids of the first triangles.
 */
export function mount(container: HTMLElement): () => void {
    let observer: ResizeObserver | null = null

    const instance = new p5(sketch => {
        const render = () => {
            const { width, height } = sketch
            sketch.randomSeed(94)
            sketch.noiseSeed(94)

            const count = Math.max(18, Math.floor((width * height) / 14000))
            const points: Point[] = Array.from({ length: count }, () => ({
                x: sketch.random(width * 0.08, width * 0.92),
                y: sketch.random(height * 0.08, height * 0.92),
            }))

            const primary = delaunay(points, width, height)
            const centres = primary.map(centroid)
            const secondary =
                centres.length >= 3 ? delaunay(centres, width, height) : []

            sketch.background(16, 18, 28)
            sketch.colorMode(sketch.HSB, 360, 100, 100, 100)

            for (const triangle of primary) {
                const [a, b, c] = triangle
                const cx = (a.x + b.x + c.x) / 3
                const cy = (a.y + b.y + c.y) / 3
                const hue = sketch.map(cx + cy, 0, width + height, 195, 265)
                sketch.noStroke()
                sketch.fill(hue, 35, 28, 100)
                sketch.triangle(a.x, a.y, b.x, b.y, c.x, c.y)
            }

            sketch.stroke(210, 18, 78, 55)
            sketch.strokeWeight(0.8)
            sketch.noFill()
            for (const [a, b, c] of primary) {
                sketch.triangle(a.x, a.y, b.x, b.y, c.x, c.y)
            }

            for (const triangle of secondary) {
                const [a, b, c] = triangle
                const cx = (a.x + b.x + c.x) / 3
                const cy = (a.y + b.y + c.y) / 3
                const hue = (sketch.map(cx - cy, -height, width, 20, 55) + 360) % 360
                sketch.noStroke()
                sketch.fill(hue, 70, 72, 42)
                sketch.triangle(a.x, a.y, b.x, b.y, c.x, c.y)
            }

            sketch.stroke(30, 80, 100, 70)
            sketch.strokeWeight(1.2)
            sketch.noFill()
            for (const [a, b, c] of secondary) {
                sketch.triangle(a.x, a.y, b.x, b.y, c.x, c.y)
            }

            sketch.noStroke()
            for (const point of points) {
                sketch.fill(210, 10, 92, 90)
                sketch.circle(point.x, point.y, 2.6)
            }
            for (const centre of centres) {
                sketch.fill(28, 85, 100, 95)
                sketch.circle(centre.x, centre.y, 3.4)
            }
        }

        const fit = () => {
            const width = Math.max(1, Math.floor(container.clientWidth))
            const height = Math.max(1, Math.floor(container.clientHeight))
            sketch.resizeCanvas(width, height)
            render()
        }

        sketch.setup = () => {
            sketch.createCanvas(1, 1)
            sketch.pixelDensity(Math.min(2, window.devicePixelRatio || 1))
            sketch.noLoop()
            fit()
            observer = new ResizeObserver(() => fit())
            observer.observe(container)
        }

        sketch.draw = () => {
            render()
        }
    }, container)

    return () => {
        observer?.disconnect()
        instance.remove()
    }
}
