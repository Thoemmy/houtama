<template>
    <div class="backups-page">
        <header class="backups-page__head">
            <div>
                <h1 class="dk-page-title backups-page__title">{{ $t("backups") }}</h1>
                <p class="backups-page__lead">{{ $t("backupsLead") }}</p>
            </div>
            <StorageSwitch v-if="$root?.isMobile" />
        </header>

        <FilterTiles v-model="filter" :tiles="tiles" :ariaLabel="$t('filterBackups')" />

        <!-- Space per host -->
        <section v-if="hostRows.length > 0" class="dk-panel backups-space" :aria-label="$t('backupSpace')">
            <div v-for="row in hostRows" :key="row.endpoint" class="backups-space__host" :data-host="row.endpoint || 'local'">
                <div class="backups-space__text">
                    <span class="backups-space__name">{{ hostName(row.endpoint) }}</span>
                    <span class="backups-space__figures">
                        {{ $t("backupSpaceUsed", [ formatBytes(row.usedBytes) ]) }}<template v-if="row.freeBytes >= 0"> · {{ $t("backupSpaceFree", [ formatBytes(row.freeBytes), formatBytes(row.totalBytes) ]) }}</template>
                    </span>
                </div>
                <div v-if="row.totalBytes > 0" class="backups-space__bar" role="img" :aria-label="$t('backupSpaceBar', [ diskPercent(row), backupPercent(row) ])">
                    <span class="backups-space__bar-used" :style="{ width: diskPercent(row) + '%' }" />
                    <span class="backups-space__bar-backups" :style="{ width: backupPercent(row) + '%' }" />
                </div>
            </div>
        </section>

        <section class="dk-panel" aria-labelledby="backups-title">
            <header class="dk-panel__head backups-toolbar">
                <h2 id="backups-title" class="visually-hidden">{{ $t("backups") }}</h2>
                <div class="backups-toolbar__search">
                    <font-awesome-icon icon="search" class="backups-toolbar__search-icon" aria-hidden="true" />
                    <input id="backups-search" v-model="search" type="search" class="form-control form-control-sm" :placeholder="$t('searchBackups')" :aria-label="$t('searchBackups')">
                </div>
                <select v-if="endpoints.length > 1" id="backups-host" v-model="host" class="form-select form-select-sm backups-toolbar__select" :aria-label="$t('host')">
                    <option value="*">{{ $t("activityAllHosts") }}</option>
                    <option v-for="endpoint in endpoints" :key="endpoint" :value="endpoint">{{ hostName(endpoint) }}</option>
                </select>
                <span class="backups-toolbar__spacer" />
                <DkButton id="backups-refresh" size="sm" variant="outline-neutral" icon="rotate" :loading="loading" :title="$t('refresh')" :aria-label="$t('refresh')" @click="load" />
            </header>

            <!-- Volumes without a backup -->
            <template v-if="filter === 'unprotected'">
                <p v-if="unprotected.length === 0" class="dk-panel__empty">{{ $t("allVolumesBackedUp") }}</p>
                <ul v-else class="backups-unprotected">
                    <li v-for="item in unprotected" :key="item.endpoint + '/' + item.name" class="backups-unprotected__item" :data-volume="item.name">
                        <font-awesome-icon icon="hard-drive" class="backups-muted" aria-hidden="true" />
                        <span class="backups-unprotected__name">{{ item.name }}</span>
                        <span v-if="showHost" class="backups-host">{{ hostName(item.endpoint) }}</span>
                        <router-link :to="volumeLink(item.name, item.endpoint, 'backups')" class="backups-unprotected__link">{{ $t("backUpNow") }} →</router-link>
                    </li>
                </ul>
            </template>

            <template v-else>
                <p v-if="loading && groups.length === 0 && !loaded" class="dk-panel__empty">{{ $t("loading") }}</p>
                <p v-else-if="groups.length === 0" class="dk-panel__empty">{{ backups.length === 0 ? $t("noBackupsAnywhere") : $t("noMatchingBackups") }}</p>

                <div v-for="group in groups" :key="group.key" class="backups-group" :data-volume="group.volume" :data-host="group.endpoint || 'local'">
                    <div class="backups-group__head">
                        <font-awesome-icon icon="hard-drive" class="backups-muted" aria-hidden="true" />
                        <router-link v-if="group.exists" :to="volumeLink(group.volume, group.endpoint, 'backups')" class="backups-group__name">{{ group.volume }}</router-link>
                        <span v-else class="backups-group__name">{{ group.volume }}</span>
                        <span v-if="!group.exists" class="backups-pill backups-pill--muted">{{ $t("volumeGone") }}</span>
                        <span v-if="showHost" class="backups-host">{{ hostName(group.endpoint) }}</span>
                        <span class="backups-group__meta">
                            {{ $t("backupCount", [ group.rows.length ], group.rows.length) }} · {{ formatBytes(group.bytes) }}<template v-if="group.keep"> · {{ $t("jobKeepsLast", [ group.keep ]) }}</template>
                        </span>
                    </div>

                    <div class="backups-rows" role="table" :aria-label="$t('backupsOf', [ group.volume ])">
                        <div v-if="!$root?.isMobile" class="backups-row backups-row--head" role="row">
                            <span role="columnheader">{{ $t("backupCreated") }}</span>
                            <span role="columnheader">{{ $t("backupReason") }}</span>
                            <span role="columnheader" class="num">{{ $t("size") }}</span>
                            <span role="columnheader">{{ $t("backupRetention") }}</span>
                            <span role="columnheader">{{ $t("restoreTest") }}</span>
                            <span role="columnheader"><span class="visually-hidden">{{ $t("actions") }}</span></span>
                        </div>
                        <div v-for="row in group.rows" :key="row.id" class="backups-row" role="row" :data-backup="row.id" :data-test="testState(row)">
                            <span role="cell" class="backups-row__time">
                                <span class="backups-row__local">{{ localDateTime(row.createdAt) }}</span>
                                <span class="backups-row__sub">{{ $t("timeAgo", [ ago(row.createdAt) ]) }} · {{ utcText(new Date(row.createdAt)) }} UTC</span>
                            </span>
                            <span role="cell"><span class="backups-pill" :class="`backups-pill--${row.reason}`">{{ reasonText(row.reason) }}</span><span v-if="row.stack" class="backups-row__stack">{{ row.stack }}</span></span>
                            <span role="cell" class="num backups-row__size">{{ formatBytes(row.sizeBytes) }}</span>
                            <span role="cell" class="backups-row__retention" :class="{ 'backups-row__retention--next': nextToGo(row) }">
                                <template v-if="row.retention.type === 'job'">
                                    <font-awesome-icon icon="clock-rotate-left" aria-hidden="true" />
                                    {{ nextToGo(row) ? $t("retentionNextToGo", [ row.retention.rank, row.retention.keep ]) : $t("retentionJob", [ row.retention.rank, row.retention.keep ]) }}
                                </template>
                                <template v-else>{{ $t("retentionManual") }}</template>
                            </span>
                            <span role="cell" class="backups-row__test">
                                <span v-if="isTesting(row)" class="backups-pill backups-pill--running">{{ $t("restoreTestRunning") }}</span>
                                <template v-else-if="row.test">
                                    <span class="backups-pill" :class="row.test.ok ? 'backups-pill--ok' : 'backups-pill--failed'">
                                        <font-awesome-icon :icon="row.test.ok ? 'check' : 'triangle-exclamation'" aria-hidden="true" />
                                        {{ row.test.ok ? $t("restoreTestOk") : $t("restoreTestFailed") }}
                                    </span>
                                    <span class="backups-row__sub">{{ $t("timeAgo", [ ago(row.test.at) ]) }} · {{ $t("filesCount", [ row.test.files ], row.test.files) }}</span>
                                    <span v-if="row.test.error" class="backups-row__error">{{ row.test.error }}</span>
                                </template>
                                <span v-else class="backups-muted">{{ $t("restoreTestNever") }}</span>
                            </span>
                            <span role="cell" class="backups-row__actions">
                                <DkButton v-if="$root.can('editor')" size="sm" variant="outline-neutral" icon="vial" class="backups-test" :loading="isTesting(row)" :disabled="hostBusy(row.endpoint) || !!working" :title="$t('restoreTestHint')" @click="testRestore(row)">{{ $t("testRestore") }}</DkButton>
                                <DkButton size="sm" variant="outline-neutral" icon="download" class="backups-download" :disabled="!!working" :title="$t('downloadBackup')" :aria-label="$t('downloadBackup')" @click="download(row)" />
                                <DkButton v-if="$root.can('editor')" size="sm" variant="outline-neutral" icon="trash" class="backups-delete" :disabled="!!working || isTesting(row)" :title="$t('deleteBackup')" :aria-label="$t('deleteBackup')" @click="removeTarget = row" />
                            </span>
                        </div>
                    </div>
                </div>
            </template>
        </section>

        <p class="backups-page__note">{{ $t("backupsWhere") }} <code>data/backups/volumes/</code> · <router-link to="/settings/jobs">{{ $t("backupJobsLink") }}</router-link></p>

        <DkModal :model-value="!!removeTarget" :title="$t('deleteBackup')" :ok-title="$t('delete')" ok-variant="danger" keep-open-on-ok :busy="working === 'delete'" @update:model-value="removeTarget = null" @ok="removeBackup">
            <p v-if="removeTarget">{{ $t("deleteBackupConfirm", [ removeTarget.volume, localDateTime(removeTarget.createdAt) ]) }}</p>
        </DkModal>
    </div>
</template>

<script setup lang="ts">
/**
 * Every volume backup of every host on one page, grouped by volume: when it
 * was made and why, its size, how long it is kept (a backup job keeps the
 * newest N scheduled ones; the rest stay until deleted) and its last restore
 * test. A restore test unpacks the backup into a throwaway volume and
 * compares the files that arrive with what the archive lists. Above, the
 * space backups use on each host's disk; a filter shows volumes that have no
 * backup at all.
 */
import { computed, getCurrentInstance, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useI18n } from "vue-i18n";
import DkButton from "../components/ui/DkButton.vue";
import DkModal from "../components/ui/DkModal.vue";
import FilterTiles from "../components/FilterTiles.vue";
import type { FilterTile } from "../components/FilterTiles.vue";
import StorageSwitch from "../components/volumes/StorageSwitch.vue";
import { ago, backupTransferURL, volumeLink } from "../components/volumes/volumes";
import type { BackupTest, VolumeBackup } from "../components/volumes/volumes";
import { formatBytes, localDateTime } from "../components/stack/stackDetails";
import { utcText } from "../components/logs/logTime";

type Retention = { type: "job"; keep: number; rank: number; jobId: number } | { type: "manual" };

interface Row extends VolumeBackup {
    endpoint: string;
    retention: Retention;
    volumeExists: boolean;
}

interface HostInfo {
    endpoint: string;
    usedBytes: number;
    freeBytes: number;
    totalBytes: number;
    volumesWithoutBackup: string[];
    testing: { volume: string; id: string } | null;
}

const FILTERS = [ "all", "untested", "failed", "gone", "unprotected" ] as const;
type Filter = typeof FILTERS[number];

const { t, te } = useI18n();
const route = useRoute();
const router = useRouter();
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const root = getCurrentInstance()?.proxy?.$root as any;

const text = (v: unknown) => typeof v === "string" ? v : "";
const filter = ref<Filter>((FILTERS as readonly string[]).includes(text(route.query.filter)) ? text(route.query.filter) as Filter : "all");
const host = ref(text(route.query.host) || "*");
const search = ref(text(route.query.q));

const backups = ref<Row[]>([]);
const hosts = ref<HostInfo[]>([]);
const loading = ref(false);
const loaded = ref(false);
const working = ref("");
/** Restore tests started from this page: endpoint/volume/id */
const testingHere = ref(new Set<string>());
const removeTarget = ref<Row | null>(null);
let generation = 0;

// From this page's own root, so it follows hosts that connect after a reload
const endpoints = computed<string[]>(() => root?.loggedIn ? Object.keys(root.agentList ?? {}).filter(e => root.agentStatusList[e] === "online") : []);
const shownEndpoints = computed(() => host.value === "*" ? endpoints.value : endpoints.value.filter(e => e === host.value));
const showHost = computed(() => endpoints.value.length > 1);

/**
 * Display name of a host
 * @param endpoint Endpoint, "" for this host
 * @returns Name
 */
function hostName(endpoint: string): string {
    return endpoint ? root.endpointDisplayFunction(endpoint) : t("thisHost");
}

/**
 * Ask one host
 * @param endpoint Host
 * @param event Agent event
 * @param args Arguments
 * @returns Answer
 */
function ask(endpoint: string, event: string, ...args: unknown[]): Promise<{ ok: boolean; msg?: string; [key: string]: unknown }> {
    return new Promise((resolve) => {
        root.emitAgent(endpoint, event, ...args, resolve);
    });
}

/** Load every shown host's backups */
async function load() {
    const id = ++generation;
    loading.value = true;
    const results = await Promise.all(shownEndpoints.value.map(async endpoint => ({ endpoint,
        res: await ask(endpoint, "backupOverview") })));
    if (id !== generation) {
        return;
    }
    const rows: Row[] = [];
    const infos: HostInfo[] = [];
    for (const { endpoint, res } of results) {
        if (!res.ok) {
            root.toastRes(res);
            continue;
        }
        for (const backup of res.backups as Omit<Row, "endpoint">[]) {
            rows.push({ ...backup,
                endpoint });
        }
        infos.push({
            endpoint,
            usedBytes: Number(res.usedBytes),
            freeBytes: Number(res.freeBytes),
            totalBytes: Number(res.totalBytes),
            volumesWithoutBackup: res.volumesWithoutBackup as string[],
            testing: res.testing as HostInfo["testing"],
        });
    }
    backups.value = rows;
    hosts.value = infos;
    loading.value = false;
    loaded.value = true;
}

const hostRows = computed(() => hosts.value);

const matches = (row: Row) => {
    const q = search.value.trim().toLowerCase();
    return !q || [ row.volume, row.stack ?? "", row.fileName ?? "", reasonText(row.reason) ].some(v => v.toLowerCase().includes(q));
};

const unprotected = computed(() => hosts.value.flatMap(info => info.volumesWithoutBackup.map(name => ({ endpoint: info.endpoint,
    name })))
    .filter(item => !search.value.trim() || item.name.toLowerCase().includes(search.value.trim().toLowerCase())));

const tiles = computed<FilterTile[]>(() => {
    const all = backups.value;
    const volumes = new Set(all.map(row => `${row.endpoint}/${row.volume}`)).size;
    const used = hosts.value.reduce((sum, info) => sum + info.usedBytes, 0);
    const untested = all.filter(row => !row.test).length;
    const failed = all.filter(row => row.test && !row.test.ok).length;
    const gone = all.filter(row => !row.volumeExists).length;
    const without = hosts.value.reduce((sum, info) => sum + info.volumesWithoutBackup.length, 0);
    return [
        { key: "all",
            label: t("backups"),
            count: all.length,
            sub: t("backupsTileSub", [ formatBytes(used), volumes ]) },
        { key: "untested",
            label: t("restoreTestNever"),
            count: untested,
            sub: t("untestedTileSub") },
        { key: "failed",
            label: t("restoreTestFailed"),
            count: failed,
            sub: t("failedTileSub"),
            tone: failed > 0 ? "warning" : "" },
        { key: "gone",
            label: t("volumeGone"),
            count: gone,
            sub: t("goneTileSub") },
        { key: "unprotected",
            label: t("withoutBackup"),
            count: without,
            sub: t("withoutBackupSub"),
            tone: without > 0 ? "accent" : "" },
    ];
});

const groups = computed(() => {
    const shown = backups.value.filter(row => matches(row) && (
        filter.value === "all" ||
        (filter.value === "untested" && !row.test) ||
        (filter.value === "failed" && row.test && !row.test.ok) ||
        (filter.value === "gone" && !row.volumeExists)));
    const byKey = new Map<string, { key: string; endpoint: string; volume: string; exists: boolean; bytes: number; keep: number; newest: string; rows: Row[] }>();
    for (const row of shown) {
        const key = `${row.endpoint}/${row.volume}`;
        let group = byKey.get(key);
        if (!group) {
            group = { key,
                endpoint: row.endpoint,
                volume: row.volume,
                exists: row.volumeExists,
                bytes: 0,
                keep: 0,
                newest: row.createdAt,
                rows: [] };
            byKey.set(key, group);
        }
        group.rows.push(row);
        group.bytes += row.sizeBytes;
        if (row.retention.type === "job") {
            group.keep = row.retention.keep;
        }
    }
    // Volumes with the newest backup first; rows newest first (as they come)
    return [ ...byKey.values() ].sort((a, b) => b.newest.localeCompare(a.newest));
});

/**
 * The reason a backup was made, in words
 * @param reason Reason
 * @returns Text
 */
function reasonText(reason: string): string {
    return te(`backupReason_${reason}`) ? t(`backupReason_${reason}`) : reason;
}

/**
 * A scheduled backup that the job's next run removes
 * @param row Backup
 * @returns True for the oldest one kept when all places are taken
 */
function nextToGo(row: Row): boolean {
    return row.retention.type === "job" && row.retention.rank >= row.retention.keep;
}

const testKey = (row: Row) => `${row.endpoint}/${row.volume}/${row.id}`;

/**
 * A restore test of this backup is running
 * @param row Backup
 * @returns True while running
 */
function isTesting(row: Row): boolean {
    if (testingHere.value.has(testKey(row))) {
        return true;
    }
    const running = hosts.value.find(info => info.endpoint === row.endpoint)?.testing;
    return !!running && running.volume === row.volume && running.id === row.id;
}

/**
 * A host runs a restore test (one at a time per host)
 * @param endpoint Host
 * @returns True while one runs
 */
function hostBusy(endpoint: string): boolean {
    return [ ...testingHere.value ].some(key => key.startsWith(endpoint + "/")) || !!hosts.value.find(info => info.endpoint === endpoint)?.testing;
}

/**
 * The test state, for tests and styles
 * @param row Backup
 * @returns never, ok or failed
 */
function testState(row: Row): string {
    return row.test ? (row.test.ok ? "ok" : "failed") : "never";
}

/**
 * Unpack the backup into a throwaway volume on its host and check it
 * @param row Backup
 */
async function testRestore(row: Row) {
    const key = testKey(row);
    testingHere.value = new Set([ ...testingHere.value, key ]);
    const res = await ask(row.endpoint, "testBackupRestore", row.volume, row.id);
    const next = new Set(testingHere.value);
    next.delete(key);
    testingHere.value = next;
    if (!res.ok) {
        root.toastRes(res);
        return;
    }
    const test = res.test as BackupTest;
    const found = backups.value.find(item => testKey(item) === key);
    if (found) {
        found.test = test;
    }
    if (test.ok) {
        root.toastSuccess(t("restoreTestPassed", [ row.volume, test.files ]));
    } else {
        root.toastError(t("restoreTestFailedMsg", [ row.volume, test.error ?? "" ]));
    }
}

/**
 * Download a backup: the host gives a ticket, the browser fetches the file with it
 * @param row Backup
 */
async function download(row: Row) {
    const res = await ask(row.endpoint, "volumeBackupDownload", row.volume, row.id);
    if (!res.ok || typeof res.ticket !== "string") {
        root.toastRes(res);
        return;
    }
    const link = document.createElement("a");
    link.href = backupTransferURL("download", res.ticket, row.endpoint);
    link.download = `${row.volume}-${row.id}.tar.gz`;
    document.body.appendChild(link);
    link.click();
    link.remove();
}

/** Delete the backup chosen in the dialog */
async function removeBackup() {
    const row = removeTarget.value;
    if (!row) {
        return;
    }
    working.value = "delete";
    const res = await ask(row.endpoint, "deleteVolumeBackup", row.volume, row.id);
    working.value = "";
    removeTarget.value = null;
    root.toastRes(res);
    if (res.ok) {
        load();
    }
}

/**
 * The disk's used share
 * @param row Host
 * @returns Percent
 */
function diskPercent(row: HostInfo): number {
    return row.totalBytes > 0 ? Math.min(100, Math.round((row.totalBytes - row.freeBytes) / row.totalBytes * 100)) : 0;
}

/**
 * The backups' share of the disk
 * @param row Host
 * @returns Percent
 */
function backupPercent(row: HostInfo): number {
    return row.totalBytes > 0 ? Math.min(100, Math.max(row.usedBytes > 0 ? 1 : 0, Math.round(row.usedBytes / row.totalBytes * 100))) : 0;
}

/** The filters in the address */
function syncQuery() {
    const query: Record<string, string> = {};
    if (filter.value !== "all") {
        query.filter = filter.value;
    }
    if (host.value !== "*") {
        query.host = host.value;
    }
    if (search.value.trim()) {
        query.q = search.value.trim();
    }
    router.replace({ query });
}

watch(filter, syncQuery);
watch(host, () => {
    syncQuery();
    load();
});
let searchTimer: ReturnType<typeof setTimeout> | undefined;
watch(search, () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(syncQuery, 300);
});

// Hosts that come online later
watch(() => JSON.stringify(endpoints.value), (now, before) => {
    if (before !== undefined) {
        load();
    }
});

onMounted(load);
</script>

<style scoped lang="scss">
.backups-page__head {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--dk-space-3) var(--dk-space-4);
    margin-bottom: var(--dk-space-4);
}

.backups-page__title {
    margin: 0;
    font-size: var(--dk-font-size-xl, 1.5rem);
}

.backups-page__lead {
    margin: var(--dk-space-1) 0 0;
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-sm);
}

.backups-page__note {
    margin-top: var(--dk-space-3);
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-xs);
}

.backups-muted {
    color: var(--dk-color-text-muted);
}

.backups-space {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
    gap: var(--dk-space-3) var(--dk-space-5);
    margin-bottom: var(--dk-space-4);
    padding: var(--dk-space-3) var(--dk-space-4);
}

.backups-space__text {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--dk-space-1) var(--dk-space-3);
    margin-bottom: var(--dk-space-2);
    font-size: var(--dk-font-size-sm);
}

.backups-space__name {
    color: var(--dk-color-text-strong);
    font-weight: 500;
}

.backups-space__figures {
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-xs);
    font-variant-numeric: tabular-nums;
}

.backups-space__bar {
    position: relative;
    height: 6px;
    overflow: hidden;
    border-radius: 3px;
    background: var(--dk-color-hover);

    span {
        position: absolute;
        top: 0;
        bottom: 0;
        left: 0;
        border-radius: 3px;
    }
}

.backups-space__bar-used {
    background: var(--dk-color-border-strong);
}

.backups-space__bar-backups {
    background: var(--dk-color-accent);
}

.backups-toolbar {
    flex-wrap: wrap;
    gap: var(--dk-space-2);
}

.backups-toolbar__search {
    position: relative;
    flex: 0 1 280px;

    input {
        padding-left: 28px;
    }

    @media (max-width: 575.98px) {
        flex: 1 1 100%;
    }
}

.backups-toolbar__search-icon {
    position: absolute;
    top: 50%;
    left: 10px;
    transform: translateY(-50%);
    color: var(--dk-color-placeholder);
    font-size: var(--dk-font-size-xs);
}

.backups-toolbar__select {
    width: auto;
}

.backups-toolbar__spacer {
    flex: 1 1 auto;
}

.backups-host {
    padding: 1px var(--dk-space-2);
    border: 1px solid var(--dk-color-border);
    border-radius: 999px;
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-xs);
}

.backups-group {
    border-top: 1px solid var(--dk-color-border);
}

.backups-group__head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--dk-space-2);
    padding: var(--dk-space-3) var(--dk-space-4) var(--dk-space-2);
    background: var(--dk-color-surface-sunken);
}

.backups-group__name {
    color: var(--dk-color-text-strong);
    font-weight: 600;
    word-break: break-all;
}

.backups-group__meta {
    margin-left: auto;
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-xs);
}

.backups-row {
    display: grid;
    grid-template-columns: minmax(15.5rem, 1.3fr) minmax(7rem, 0.7fr) 5.5rem minmax(12rem, 1.2fr) minmax(12rem, 1.4fr) 14rem;
    align-items: center;
    gap: var(--dk-space-3);
    padding: var(--dk-space-2) var(--dk-space-4);
    border-top: 1px solid var(--dk-color-border);
    font-size: var(--dk-font-size-sm);

    &:hover:not(.backups-row--head) {
        background: var(--dk-color-hover);
    }

    .num {
        font-variant-numeric: tabular-nums;
        text-align: right;
    }

    @media (max-width: 767.98px) {
        grid-template-columns: 1fr auto;

        .backups-row__test {
            grid-column: 1 / -1;
        }

        .backups-row__retention {
            text-align: right;
        }

        .backups-row__actions {
            grid-column: 1 / -1;
            justify-content: flex-start;
        }

        .num {
            text-align: left;
        }
    }
}

.backups-row--head {
    padding-top: var(--dk-space-1);
    padding-bottom: var(--dk-space-1);
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-xs);
    font-weight: 500;
}

.backups-row__time,
.backups-row__test {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
}

.backups-row__test {
    align-items: flex-start;
}

.backups-row__local {
    color: var(--dk-color-text-strong);
}

.backups-row__time .backups-row__sub {
    white-space: nowrap;

    @media (max-width: 767.98px) {
        white-space: normal;
    }
}

.backups-row__sub {
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-xs);
    font-variant-numeric: tabular-nums;
}

.backups-row__stack {
    margin-left: var(--dk-space-2);
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-xs);
}

.backups-row__retention {
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-xs);
}

.backups-row__retention--next {
    color: var(--dk-color-text-strong);

    svg {
        color: var(--dk-color-status-warning);
    }
}

.backups-row__error {
    color: var(--dk-color-danger);
    font-size: var(--dk-font-size-xs);
    word-break: break-word;
}

.backups-row__actions {
    display: flex;
    justify-content: flex-end;
    gap: var(--dk-space-1);
    white-space: nowrap;
}

.backups-pill {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 1px var(--dk-space-2);
    border-radius: 999px;
    background: var(--dk-color-hover);
    color: var(--dk-color-text);
    font-size: var(--dk-font-size-xs);
    white-space: nowrap;
}

.backups-pill--ok {
    background: color-mix(in srgb, var(--dk-color-success) 16%, transparent);
    color: var(--dk-color-text-strong);

    svg {
        color: var(--dk-color-success);
    }
}

.backups-pill--failed {
    background: color-mix(in srgb, var(--dk-color-danger) 14%, transparent);
    color: var(--dk-color-danger);
}

.backups-pill--running {
    background: color-mix(in srgb, var(--dk-color-status-warning) 18%, transparent);
    color: var(--dk-color-text-strong);
}

.backups-pill--muted {
    border: 1px dashed var(--dk-color-border);
    background: transparent;
    color: var(--dk-color-text-muted);
}

.backups-unprotected {
    margin: 0;
    padding: 0;
    list-style: none;
}

.backups-unprotected__item {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--dk-space-2);
    padding: var(--dk-space-3) var(--dk-space-4);
    border-top: 1px solid var(--dk-color-border);
    font-size: var(--dk-font-size-sm);
}

.backups-unprotected__name {
    color: var(--dk-color-text-strong);
    font-weight: 500;
    word-break: break-all;
}

.backups-unprotected__link {
    margin-left: auto;
    font-size: var(--dk-font-size-xs);
}
</style>
