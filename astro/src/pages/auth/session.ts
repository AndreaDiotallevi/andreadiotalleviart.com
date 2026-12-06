import type { APIRoute } from "astro"
import {
    ADMIN_SESSION_COOKIE_NAME,
    isAdminUser,
    verifyAdminSessionToken,
} from "@utils/auth"

export const prerender = false

export const GET: APIRoute = async ({ cookies }) => {
    const token = cookies.get(ADMIN_SESSION_COOKIE_NAME)?.value
    let loggedIn = false

    if (token) {
        try {
            const sessionClaims = await verifyAdminSessionToken(token)
            loggedIn = !!sessionClaims && isAdminUser(sessionClaims.groups)
        } catch {
            loggedIn = false
        }
    }

    return new Response(JSON.stringify({ loggedIn }), {
        headers: {
            "Content-Type": "application/json",
            "Cache-Control": "no-store",
        },
    })
}
