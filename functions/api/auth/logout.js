import { clearedSessionCookie, json } from "../../../functions-shared/auth.js";

export function onRequestPost({ request }) {
    return json({ ok: true }, 200, { "set-cookie": clearedSessionCookie(request) });
}
