import type { APIRoute } from "astro"
import {
    ADMIN_GOOGLE_LOGOUT_COOKIE_NAME,
    ADMIN_SESSION_COOKIE_NAME,
    buildCognitoLogoutUrl,
    shouldUseSecureCookie,
} from "@utils/auth"

export const prerender = false
const NOINDEX_ROBOTS_TAG = "noindex, nofollow, noarchive"

export const GET: APIRoute = async ({ cookies, url }) => {
    const secure = shouldUseSecureCookie(url)

    cookies.set(ADMIN_SESSION_COOKIE_NAME, "", {
        path: "/",
        httpOnly: true,
        sameSite: "lax",
        secure,
        maxAge: 0,
    })
    // Cognito logout does not end the Google session. This cookie tells the
    // next page to continue on to Google's logout after Cognito redirects home.
    cookies.set(ADMIN_GOOGLE_LOGOUT_COOKIE_NAME, "1", {
        path: "/",
        httpOnly: false,
        sameSite: "lax",
        secure,
        maxAge: 120,
    })

    try {
        const logoutUrl = buildCognitoLogoutUrl({ url })
        return new Response(null, {
            status: 302,
            headers: {
                Location: logoutUrl,
                "X-Robots-Tag": NOINDEX_ROBOTS_TAG,
            },
        })
    } catch (error) {
        return new Response(null, {
            status: 302,
            headers: {
                Location: "/",
                "X-Robots-Tag": NOINDEX_ROBOTS_TAG,
            },
        })
    }
}
