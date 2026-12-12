import express, { Request, Response, NextFunction } from "express";
import { log } from "./log";
import { envSetting } from "./env";

/**
 * Sources allowed in frame-ancestors from KONTAMA_FRAME_ANCESTORS: a space
 * separated list of origins (https://dash.example.com), host patterns
 * (*.example.com) or the keywords 'self' and 'none'. Anything else (a ";" that
 * would add a directive of its own, a path, a quote in the wrong place) makes
 * the whole value invalid, and framing stays forbidden.
 */
const SOURCE = /^(?:'self'|'none'|(?:https?:\/\/)?(?:\*\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*(?::(?:\d{1,5}|\*))?)$/i;

/**
 * The frame-ancestors value: 'none' unless KONTAMA_FRAME_ANCESTORS allows
 * dashboards (Homarr, Organizr, Home Assistant) to embed Kontama
 * @param value The environment variable's value
 * @returns The sources, or "'none'"
 */
export function frameAncestors(value: string | undefined): string {
    const sources = (value ?? "").trim().split(/\s+/).filter(s => s !== "");
    if (sources.length === 0) {
        return "'none'";
    }
    const bad = sources.filter(s => !SOURCE.test(s));
    if (bad.length > 0) {
        log.warn("server", `KONTAMA_FRAME_ANCESTORS has invalid sources (${bad.join(" ")}); embedding stays forbidden`);
        return "'none'";
    }
    if (sources.includes("'none'") && sources.length > 1) {
        log.warn("server", "KONTAMA_FRAME_ANCESTORS: 'none' can't be combined with other sources; embedding stays forbidden");
        return "'none'";
    }
    return sources.join(" ");
}

/** Where browsers report what the policy blocked */
export const REPORT_PATH = "/api/csp-report";

/**
 * The Content-Security-Policy for the web UI. Scripts come only from the
 * server itself (Vite's build has no inline scripts and no eval). Inline
 * styles stay allowed: CodeMirror, xterm.js and Font Awesome add <style>
 * elements at run time. Images may come from https, for the logos of app
 * templates. The socket connects to the same origin.
 * @param ancestors The frame-ancestors sources
 * @returns The header value
 */
export function contentSecurityPolicy(ancestors: string): string {
    return [
        "default-src 'self'",
        "script-src 'self'",
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: https:",
        "font-src 'self' data:",
        "connect-src 'self'",
        "worker-src 'self'",
        "manifest-src 'self'",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        `frame-ancestors ${ancestors}`,
        `report-uri ${REPORT_PATH}`,
    ].join("; ");
}

/**
 * Express middleware that sends the security headers with every response
 * @returns The middleware
 */
export function securityHeaders() {
    const ancestors = frameAncestors(envSetting("FRAME_ANCESTORS"));
    if (ancestors !== "'none'") {
        log.info("server", `Kontama may be embedded by: ${ancestors}`);
    }
    const csp = contentSecurityPolicy(ancestors);
    return (_req: Request, res: Response, next: NextFunction) => {
        res.setHeader("Content-Security-Policy", csp);
        // For browsers without frame-ancestors; it can't express a list of sources
        if (ancestors === "'none'") {
            res.setHeader("X-Frame-Options", "DENY");
        }
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("Referrer-Policy", "same-origin");
        next();
    };
}

/** Reports already logged, so a page that keeps hitting the policy logs once */
const reported = new Set<string>();
const MAX_REPORTED = 200;

/**
 * Express route for the browser's violation reports: each distinct block is
 * logged once as a warning in the server log, as a hint that something in the
 * UI (or a browser extension) needs a source the policy doesn't allow
 * @returns The router
 */
export function cspReportRouter() {
    const router = express.Router();
    router.post(REPORT_PATH, express.json({ type: [ "application/csp-report", "application/json" ],
        limit: "16kb" }), (req: Request, res: Response) => {
        res.status(204).end();
        const report = (req.body as Record<string, Record<string, unknown> | undefined> | undefined)?.["csp-report"];
        if (!report || typeof report !== "object" || reported.size >= MAX_REPORTED) {
            return;
        }
        const text = (v: unknown) => typeof v === "string" ? v.replace(/[^\x20-\x7e]/g, "?").slice(0, 200) : "";
        const directive = text(report["effective-directive"] ?? report["violated-directive"]);
        const blocked = text(report["blocked-uri"]).replace(/[?#].*$/, "");
        const key = directive + " " + blocked;
        if (reported.has(key)) {
            return;
        }
        reported.add(key);
        log.warn("server", `CSP blocked ${blocked || "(unknown)"} (${directive}) on ${text(report["document-uri"]).replace(/[?#].*$/, "")}`);
    });
    return router;
}
