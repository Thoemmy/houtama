<template>
    <div class="logs-tab">
        <section class="dk-panel logs-panel">
            <div class="logs-toolbar">
                <div class="logs-toolbar__search">
                    <font-awesome-icon icon="search" class="logs-toolbar__search-icon" aria-hidden="true" />
                    <label class="visually-hidden" for="audit-search">{{ $t("auditSearch") }}</label>
                    <input id="audit-search" v-model="search" type="search" class="form-control form-control-sm" :placeholder="$t('auditSearch')" autocomplete="off">
                </div>
                <div class="logs-toolbar__selects">
                    <label class="visually-hidden" for="audit-user">{{ $t("auditFilterUser") }}</label>
                    <select id="audit-user" v-model="user" class="form-select form-select-sm">
                        <option value="">{{ $t("auditAllUsers") }}</option>
                        <option v-for="name in users" :key="name" :value="name">{{ name }}</option>
                    </select>
                    <DkButton id="audit-export" size="sm" variant="outline-neutral" icon="download" :disabled="entries.length === 0" @click="exportCsv">{{ $t("activityExport") }}</DkButton>
                    <DkButton size="sm" variant="outline-neutral" icon="rotate" :title="$t('activityRefresh')" :aria-label="$t('activityRefresh')" :loading="loading" @click="reload" />
                </div>
                <div class="logs-chips" role="group" :aria-label="$t('activityFilterKind')">
                    <button
                        v-for="kind in KIND_CHIPS" :id="`audit-kind-${kind || 'all'}`" :key="kind" type="button"
                        class="logs-chip" :aria-pressed="category === kind" @click="category = kind"
                    >
                        <font-awesome-icon v-if="kind" :icon="CATEGORY_ICONS[kind]" aria-hidden="true" />
                        {{ kind ? $t(`auditKind_${kind}`) : $t("activityAllKinds") }}
                    </button>
                    <span class="logs-chips__divider" aria-hidden="true" />
                    <button id="audit-failed" type="button" class="logs-chip logs-chip--danger" :aria-pressed="failed" @click="failed = !failed">
                        <font-awesome-icon icon="circle-exclamation" aria-hidden="true" />
                        {{ $t("auditOnlyFailed") }}
                    </button>
                </div>
            </div>

            <p v-if="loading && entries.length === 0" class="logs-empty">{{ $t("loading") }}</p>
            <div v-else-if="entries.length === 0" class="logs-empty">
                <font-awesome-icon icon="key" class="logs-empty__icon" aria-hidden="true" />
                <p>{{ filtered ? $t("activityNoMatch") : $t("auditEmpty") }}</p>
            </div>
            <div v-else class="logs-table logs-table--audit" :class="{ 'logs-table--host': showHost }" role="table" :aria-label="$t('auditLog')">
                <div class="logs-table__head" role="row">
                    <span role="columnheader">{{ $t("activityColTime") }} <span v-if="zone" class="logs-table__zone">{{ zone }}</span></span>
                    <span role="columnheader">{{ $t("activityColEvent") }}</span>
                    <span role="columnheader">{{ $t("auditColUser") }}</span>
                    <span v-if="showHost" role="columnheader" class="logs-table__host-head">{{ $t("activityColHost") }}</span>
                    <span role="columnheader" class="logs-table__utc-head">UTC</span>
                </div>
                <div v-for="day in days" :key="day.key" class="logs-day" role="rowgroup" :data-day="day.key">
                    <div class="logs-day__title" role="row">
                        <span role="cell">
                            <strong>{{ day.title }}</strong>
                            <span v-if="day.subtitle" class="logs-day__date">{{ day.subtitle }}</span>
                            <span class="logs-day__count">{{ $t("activityCount", day.rows.length) }}</span>
                        </span>
                    </div>
                    <template v-for="row in day.rows" :key="row.id">
                        <div
                            class="logs-row logs-row--clickable audit-row" :class="[`logs-row--${row.tone}`, { 'audit-row--open': open === row.id }]"
                            role="row" :data-action="row.action" :data-result="row.result ?? ''" tabindex="0" :aria-expanded="open === row.id"
                            @click="toggle(row.id)" @keydown.enter.prevent="toggle(row.id)" @keydown.space.prevent="toggle(row.id)"
                        >
                            <time role="cell" class="logs-row__time" :datetime="row.time" :title="row.localFull">{{ row.localTime }}</time>
                            <span role="cell" class="logs-row__event">
                                <span class="logs-row__icon" :class="`logs-row__icon--${row.tone}`" :title="$t(`auditKind_${row.kind}`)">
                                    <font-awesome-icon :icon="CATEGORY_ICONS[row.kind]" aria-hidden="true" />
                                </span>
                                <span class="logs-row__text">
                                    {{ row.words }}
                                    <code v-if="row.target" class="logs-row__detail audit-row__target" :title="row.target">{{ row.target }}</code>
                                    <span v-if="row.change" class="audit-row__change">{{ row.change }}</span>
                                    <span v-if="row.result === 'failed'" class="audit-row__failed">{{ $t("auditFailed") }}</span>
                                </span>
                            </span>
                            <span role="cell" class="logs-row__user audit-row__who" :class="{ 'logs-row__user--system': !row.username }">
                                <span class="logs-row__avatar" aria-hidden="true">
                                    <font-awesome-icon v-if="!row.username" icon="user" />
                                    <template v-else>{{ row.username.charAt(0).toUpperCase() }}</template>
                                </span>
                                <span class="audit-row__who-text">
                                    <span class="logs-row__user-name">{{ row.username || "—" }}</span>
                                    <span v-if="row.ip" class="audit-row__ip">{{ row.ip }}</span>
                                </span>
                            </span>
                            <span v-if="showHost" role="cell" class="logs-row__host">{{ hostName(row.endpoint) }}</span>
                            <time role="cell" class="logs-row__utc" :datetime="row.time">{{ row.utc }}</time>
                        </div>
                        <div v-if="open === row.id" class="audit-detail" role="row">
                            <dl role="cell" class="audit-detail__list">
                                <div><dt>{{ $t("auditResult") }}</dt><dd>{{ row.result === "failed" ? $t("auditFailed") : row.result === "ok" ? $t("auditOk") : "—" }}</dd></div>
                                <div><dt>{{ $t("activityColHost") }}</dt><dd>{{ hostName(row.endpoint) }}</dd></div>
                                <div><dt>{{ $t("auditIp") }}</dt><dd><code>{{ row.ip || "—" }}</code></dd></div>
                                <div><dt>{{ $t("auditBrowser") }}</dt><dd class="audit-detail__ua">{{ row.userAgent || "—" }}</dd></div>
                                <div v-if="row.pretty" class="audit-detail__wide"><dt>{{ $t("auditDetail") }}</dt><dd><pre>{{ row.pretty }}</pre></dd></div>
                            </dl>
                        </div>
                    </template>
                </div>
            </div>

            <div v-if="hasMore" class="logs-more">
                <DkButton id="audit-more" size="sm" variant="outline-neutral" icon="chevron-down" :loading="loading" @click="loadMore">{{ $t("activityLoadMore") }}</DkButton>
            </div>
            <p v-else-if="entries.length > 0" class="logs-end">
                {{ retentionDays === 0 ? $t("auditKeptForever") : $t("auditKeptDays", [ retentionDays ], retentionDays) }}
                <router-link to="/settings/security">{{ $t("auditChangeRetention") }}</router-link>
            </p>
        </section>
    </div>
</template>

<script setup lang="ts">
/**
 * The audit log of this host (backend/audit.ts): who changed what in
 * Kontama, from which address, also on other hosts. Newest first, grouped
 * by day, in local time and UTC; a row opens to show the values sent, the
 * address and the browser. Filters (search, kind, user, failed only) are
 * kept in the address.
 */
import { computed, getCurrentInstance, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useI18n } from "vue-i18n";
import DkButton from "../ui/DkButton.vue";
import { dayGroups, localZone, pad, utcText } from "./logTime";

type Category = "auth" | "settings" | "hosts" | "security" | "jobs" | "git" | "access" | "data";
interface AuditEntry {
    id: number;
    time: string;
    action: string;
    result?: string;
    username?: string;
    ip?: string;
    userAgent?: string;
    endpoint: string;
    target?: string;
    detail?: string;
}

const CATEGORIES: Category[] = [ "auth", "settings", "hosts", "security", "jobs", "git", "access", "data" ];
const KIND_CHIPS: (Category | "")[] = [ "", ...CATEGORIES ];
const CATEGORY_ICONS: Record<Category, string> = {
    auth: "key",
    settings: "sliders",
    hosts: "server",
    security: "shield-halved",
    jobs: "clock-rotate-left",
    git: "code-branch",
    access: "terminal",
    data: "hard-drive",
};
/** Kind of each action, as in backend/audit.ts */
const ACTION_KIND: Record<string, Category> = {};
const KIND_ACTIONS: Record<Category, string[]> = {
    auth: [ "login", "login_failed", "login_2fa_failed", "login_blocked", "sso_login", "sso_login_failed", "sso_user_created", "sso_settings", "password_changed", "setup", "sessions_signed_out", "logout", "user_added", "user_updated", "user_password_reset", "user_removed", "permission_denied" ],
    settings: [ "setting_changed", "settings_saved", "template_catalog_added", "template_catalog_removed", "template_catalog_selected" ],
    hosts: [ "agent_added", "agent_removed", "agent_updated" ],
    security: [ "registry_login", "registry_logout", "scan_setting", "signature_setting", "signature_rule_saved", "signature_rule_deleted", "enforcement_setting" ],
    jobs: [ "job_saved", "job_enabled", "job_deleted", "job_run", "image_pinned" ],
    git: [ "git_repo_added", "git_repo_updated", "git_repo_removed", "git_stack_linked", "git_stack_unlinked", "git_auto_deploy" ],
    access: [ "console_opened", "shell_opened", "backup_downloaded" ],
    data: [ "volume_created", "volume_removed", "volumes_removed", "volume_restored", "backup_deleted", "image_removed", "images_pruned", "network_created", "network_removed", "networks_pruned", "stack_path_deleted" ],
};
for (const [ kind, actions ] of Object.entries(KIND_ACTIONS)) {
    for (const action of actions) {
        ACTION_KIND[action] = kind as Category;
    }
}
const PAGE = 50;

const { t, te, locale } = useI18n();
const route = useRoute();
const router = useRouter();
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const root = getCurrentInstance()?.proxy?.$root as any;

const text = (v: unknown) => typeof v === "string" ? v : "";
const category = ref<Category | "">(CATEGORIES.includes(text(route.query.kind) as Category) ? text(route.query.kind) as Category : "");
const user = ref(text(route.query.user));
const search = ref(text(route.query.q));
const failed = ref(route.query.failed === "1");

const entries = ref<AuditEntry[]>([]);
const users = ref<string[]>([]);
const retentionDays = ref(90);
const hasMore = ref(false);
const loading = ref(false);
const open = ref<number | null>(null);
let generation = 0;

const zone = localZone();
const showHost = computed(() => Object.keys(root?.agentList ?? {}).length > 1);
const filtered = computed(() => !!category.value || !!user.value || !!search.value.trim() || failed.value);

/**
 * Display name of a host
 * @param endpoint Endpoint, "" for this host
 * @returns Name
 */
function hostName(endpoint: string): string {
    return endpoint ? root.endpointDisplayFunction(endpoint) : t("thisHost");
}

/**
 * Load a page
 * @param more Older entries after the ones loaded; otherwise start over
 */
function load(more: boolean) {
    if (!root?.loggedIn) {
        return;
    }
    const run = ++generation;
    loading.value = true;
    const before = more && entries.value.length > 0 ? entries.value[entries.value.length - 1].id : undefined;
    root.getSocket().emit("auditPage", {
        before,
        limit: PAGE,
        category: category.value || undefined,
        username: user.value || undefined,
        failed: failed.value || undefined,
        search: search.value.trim() || undefined,
    }, (res: { ok: boolean; entries?: AuditEntry[]; hasMore?: boolean; users?: string[]; retentionDays?: number; msg?: string }) => {
        if (run !== generation) {
            return;
        }
        loading.value = false;
        if (!res.ok) {
            root.toastRes(res);
            return;
        }
        entries.value = more ? [ ...entries.value, ...(res.entries ?? []) ] : res.entries ?? [];
        hasMore.value = res.hasMore === true;
        users.value = res.users ?? [];
        retentionDays.value = res.retentionDays ?? 90;
    });
}

/** Start over with the current filters */
function reload() {
    open.value = null;
    load(false);
}

/** Older entries */
function loadMore() {
    load(true);
}

/**
 * Open or close a row's details
 * @param id Entry ID
 */
function toggle(id: number) {
    open.value = open.value === id ? null : id;
}

/** Filters into the address */
function syncQuery() {
    const query: Record<string, string> = {};
    if (category.value) {
        query.kind = category.value;
    }
    if (user.value) {
        query.user = user.value;
    }
    if (failed.value) {
        query.failed = "1";
    }
    if (search.value.trim()) {
        query.q = search.value.trim();
    }
    router.replace({ query });
}

watch([ category, user, failed ], () => {
    syncQuery();
    reload();
});

let searchTimer: ReturnType<typeof setTimeout> | undefined;
watch(search, () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
        syncQuery();
        reload();
    }, 300);
});

// Signed in after a reload
watch(() => root?.loggedIn, (now) => {
    if (now) {
        reload();
    }
});

onMounted(reload);

/**
 * The values sent, parsed
 * @param detail Detail text
 * @returns Value, or the text
 */
function parsed(detail: string | undefined): unknown {
    if (!detail) {
        return undefined;
    }
    try {
        return JSON.parse(detail);
    } catch {
        return detail;
    }
}

/**
 * A value in a few characters
 * @param value Value
 * @returns Text
 */
function short(value: unknown): string {
    if (value === null || value === undefined || value === "") {
        return "—";
    }
    const s = typeof value === "string" ? value : JSON.stringify(value);
    return s.length > 40 ? s.slice(0, 39) + "…" : s;
}

/**
 * An entry as a row of the table
 * @param entry Entry
 * @returns Row
 */
function rowOf(entry: AuditEntry) {
    const date = new Date(entry.time);
    const value = parsed(entry.detail);
    const kind = ACTION_KIND[entry.action] ?? "settings";
    let change = "";
    if (entry.action === "setting_changed" && value && typeof value === "object" && "after" in value) {
        const v = value as { before: unknown; after: unknown };
        change = `${short(v.before)} → ${short(v.after)}`;
    } else if (/_setting$|^job_enabled$|^image_pinned$/.test(entry.action) && value !== undefined && typeof value !== "object") {
        change = `→ ${short(value)}`;
    }
    let tone = "neutral";
    if (entry.result === "failed") {
        tone = "danger";
    } else if (entry.action === "login") {
        tone = "success";
    } else if (kind === "data" && !/created/.test(entry.action) || kind === "access") {
        tone = "warning";
    }
    return {
        ...entry,
        localTime: date.toLocaleTimeString(locale.value, { hour: "2-digit",
            minute: "2-digit",
            second: "2-digit" }),
        localFull: date.toLocaleString(locale.value, { dateStyle: "full",
            timeStyle: "medium" }),
        utc: utcText(date),
        kind,
        tone,
        words: te(`audit_${entry.action}`) ? t(`audit_${entry.action}`) : entry.action,
        change,
        pretty: value === undefined ? "" : typeof value === "string" ? value : JSON.stringify(value, null, 2),
    };
}

const days = computed(() => dayGroups(entries.value, rowOf, t, locale.value));

/** The entries loaded, as a CSV file */
function exportCsv() {
    const cell = (v: string) => /[",\n;]/.test(v) ? `"${v.replace(/"/g, "\"\"")}"` : v;
    const lines = [ [ "time_utc", "action", "result", "user", "ip", "host", "target", "detail", "user_agent" ].join(",") ];
    for (const entry of entries.value) {
        lines.push([ new Date(entry.time).toISOString(), entry.action, entry.result ?? "", entry.username ?? "", entry.ip ?? "", entry.endpoint || "local", entry.target ?? "", entry.detail ?? "", entry.userAgent ?? "" ].map(v => cell(String(v))).join(","));
    }
    const url = URL.createObjectURL(new Blob([ lines.join("\n") + "\n" ], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    const now = new Date();
    a.download = `audit-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}
</script>

<style scoped lang="scss">
.logs-table--audit {
    --logs-columns: 6.5rem minmax(0, 1fr) 12rem 10.5rem;

    &.logs-table--host {
        --logs-columns: 6.5rem minmax(0, 1fr) 12rem 9rem 10.5rem;
    }
}

.audit-row {
    cursor: pointer;

    &:focus-visible {
        outline: 2px solid var(--dk-color-accent);
        outline-offset: -2px;
    }

    &--open {
        background: var(--dk-color-surface-sunken);
        border-bottom-color: transparent;
    }
}

.audit-row__change {
    margin-left: 4px;
    color: var(--dk-color-text-muted);
    font-family: var(--dk-font-mono);
    font-size: var(--dk-font-size-xs);
}

.audit-row__failed {
    margin-left: 6px;
    padding: 0 6px;
    border-radius: var(--dk-radius-pill);
    background: color-mix(in srgb, var(--dk-color-danger) 16%, transparent);
    color: var(--dk-color-danger);
    font-size: var(--dk-font-size-xs);
    font-weight: 600;
}

.audit-row__who-text {
    display: flex;
    flex-direction: column;
    min-width: 0;
    line-height: 1.25;
}

.audit-row__ip {
    overflow: hidden;
    color: var(--dk-color-text-muted);
    font-family: var(--dk-font-mono);
    font-size: 0.68rem;
    text-overflow: ellipsis;
}

.audit-detail {
    padding: var(--dk-space-2) var(--dk-space-4) var(--dk-space-3) calc(6.5rem + var(--dk-space-3) + var(--dk-space-4) + 26px + var(--dk-space-3));
    border-bottom: 1px solid var(--dk-color-border);
    background: var(--dk-color-surface-sunken);
    font-size: var(--dk-font-size-xs);
}

.audit-detail__list {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(12rem, 1fr));
    gap: var(--dk-space-2) var(--dk-space-4);
    margin: 0;

    dt {
        color: var(--dk-color-text-muted);
        font-weight: 600;
        letter-spacing: 0.04em;
        text-transform: uppercase;
    }

    dd {
        margin: 2px 0 0;
        color: var(--dk-color-text);
        overflow-wrap: anywhere;
    }

    pre {
        max-height: 16rem;
        margin: 0;
        padding: var(--dk-space-2);
        overflow: auto;
        border-radius: var(--dk-radius-xs);
        background: var(--dk-color-code-bg);
        color: var(--dk-color-code-text);
        font-size: var(--dk-font-size-xs);
        white-space: pre-wrap;
    }
}

.audit-detail__wide {
    grid-column: 1 / -1;
}

@media (max-width: 1199.98px) {
    .logs-table--audit.logs-table--host {
        --logs-columns: 6.5rem minmax(0, 1fr) 12rem 10.5rem;
    }
}

@media (max-width: 767.98px) {
    .audit-detail {
        padding: var(--dk-space-2) var(--dk-space-3) var(--dk-space-3);
    }

    .audit-row__who-text {
        flex-direction: row;
        gap: var(--dk-space-2);
    }
}
</style>
