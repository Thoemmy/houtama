<template>
    <div class="stack-files">
        <section class="dk-panel mb-4" aria-labelledby="stack-files-title">
            <header class="dk-panel__head">
                <h2 id="stack-files-title" class="dk-panel__title">{{ $t("stackFolder") }}</h2>
                <code class="stack-files__root" :title="rootPath">{{ rootPath }}</code>
                <DkButton size="sm" variant="outline-neutral" icon="rotate" class="ms-auto" :title="$t('refresh')" :aria-label="$t('refresh')" @click="reload" />
            </header>

            <p v-if="!folders[''] || folders[''].loading && !folders[''].entries" class="dk-panel__empty">{{ $t("loading") }}</p>
            <p v-else-if="folders[''].error" class="dk-panel__empty">{{ folders[''].error }}</p>
            <ul v-else class="file-tree">
                <FileRow
                    v-for="row in rows('')"
                    :key="row.key"
                    :row="row"
                    :folder="folders[row.key]"
                    @toggle="toggle(row)"
                    @delete="askDelete(row.entry)"
                />
            </ul>
            <p v-if="leftovers > 0" class="stack-files__note">
                <font-awesome-icon icon="circle-info" aria-hidden="true" />
                {{ $t("leftoverNote", [ leftovers ], leftovers) }}
            </p>
        </section>

        <section v-if="external.length > 0" class="dk-panel" aria-labelledby="stack-external-title">
            <header class="dk-panel__head">
                <h2 id="stack-external-title" class="dk-panel__title">{{ $t("mountedFromElsewhere") }} <span class="dk-panel__count">{{ external.length }}</span></h2>
                <span class="dk-panel__hint">{{ $t("mountedFromElsewhereHint") }}</span>
            </header>
            <ul class="file-tree">
                <template v-for="mount in external" :key="mount.service + mount.source + mount.target">
                    <li class="file-row file-row--external">
                        <button
                            v-if="mount.type !== 'file'"
                            type="button"
                            class="file-row__toggle"
                            :aria-expanded="isOpen(extKey(mount.source)) ? 'true' : 'false'"
                            :aria-label="$t(isOpen(extKey(mount.source)) ? 'collapseFolder' : 'expandFolder', [ mount.source ])"
                            @click="toggleExternal(mount.source)"
                        >
                            <font-awesome-icon :icon="isOpen(extKey(mount.source)) ? 'chevron-down' : 'chevron-right'" aria-hidden="true" />
                        </button>
                        <span v-else class="file-row__toggle file-row__toggle--none" />
                        <font-awesome-icon :icon="mount.type === 'file' ? 'file' : 'folder'" class="file-row__icon" aria-hidden="true" />
                        <span class="file-row__name">{{ mount.source }}</span>
                        <span class="file-badge file-badge--mount">{{ $t("mountedAt", [ mount.service, mount.target ]) }}</span>
                        <span v-if="mount.readOnly" class="file-badge">ro</span>
                        <span v-if="!mount.visible" class="file-row__hint">{{ $t("readThroughDocker") }}</span>
                    </li>
                    <template v-if="isOpen(extKey(mount.source))">
                        <FileRow
                            v-for="row in rows(extKey(mount.source), 1)"
                            :key="row.key"
                            :row="row"
                            :folder="folders[row.key]"
                            @toggle="toggle(row)"
                        />
                        <li v-if="folders[extKey(mount.source)]?.error" class="file-row file-row--message" :style="{ '--depth': 1 }">{{ folders[extKey(mount.source)].error }}</li>
                    </template>
                </template>
            </ul>
        </section>

        <section v-if="volumes.length > 0" class="dk-panel mt-4" aria-labelledby="stack-volumes-title">
            <header class="dk-panel__head">
                <h2 id="stack-volumes-title" class="dk-panel__title">{{ $t("volumes") }} <span class="dk-panel__count">{{ volumes.length }}</span></h2>
                <span class="dk-panel__hint">{{ $t("stackVolumesHint") }}</span>
            </header>
            <ul class="file-tree">
                <li v-for="volume in volumes" :key="volume.key" class="file-row stack-volume" :data-volume="volume.name">
                    <span class="file-row__toggle file-row__toggle--none" />
                    <font-awesome-icon icon="hard-drive" class="file-row__icon" aria-hidden="true" />
                    <router-link v-if="volume.exists" :to="volumeLink(volume.name)" class="file-row__name stack-volume__name">{{ volume.name }}</router-link>
                    <span v-else class="file-row__name">{{ volume.name }}</span>
                    <span v-for="mount in volume.mounts" :key="mount.service + mount.target" class="file-badge file-badge--mount">
                        {{ $t("mountedAt", [ mount.service, mount.target ]) }}<template v-if="mount.readOnly"> · ro</template>
                    </span>
                    <span v-if="volume.external" class="file-badge" :title="$t('externalVolumeHint')">external</span>
                    <span v-if="!volume.exists" class="file-row__hint">{{ $t(volume.external ? "externalVolumeMissing" : "volumeCreatedOnDeploy") }}</span>
                    <span v-else-if="volume.mounts.length === 0" class="file-badge file-badge--leftover">{{ $t("volumeDeclaredUnused") }}</span>
                    <span class="stack-volume__meta">
                        <span v-if="volume.exists && volume.sizeBytes >= 0">{{ formatBytes(volume.sizeBytes) }}</span>
                        <router-link v-if="volume.exists" :to="volumeLink(volume.name, 'backups')" class="stack-volume__backups">
                            <template v-if="volume.backups > 0">{{ $t("backupCount", [ volume.backups ], volume.backups) }}</template>
                            <template v-else>{{ $t("noBackups") }}</template>
                        </router-link>
                    </span>
                </li>
            </ul>
        </section>

        <DkModal
            :model-value="!!deleteTarget"
            :title="$t(deleteTarget?.type === 'dir' ? 'deleteFolder' : 'deleteFile')"
            :ok-title="$t('delete')"
            ok-variant="danger"
            keep-open-on-ok
            :busy="deleting"
            @update:model-value="deleteTarget = $event ? deleteTarget : null"
            @ok="confirmDelete"
        >
            <p>{{ $t(deleteTarget?.type === "dir" ? "deleteFolderMsg" : "deleteFileMsg", [ deleteTarget?.path, formatBytes(Math.max(0, deleteTarget?.sizeBytes ?? 0)) ]) }}</p>
            <template v-if="deleteTarget?.type === 'dir'">
                <label for="delete-path-confirm" class="form-label">{{ $t("typeNameToConfirm", [ deleteTarget?.name ]) }}</label>
                <input id="delete-path-confirm" v-model="deleteConfirm" class="form-control stack-files__mono" autocomplete="off" @keydown.enter.prevent="confirmDelete">
            </template>
        </DkModal>
    </div>
</template>

<script setup lang="ts">
/**
 * The Files tab: the stack's folder as a tree, one level loaded at a
 * time, with what the compose file mounts or uses, leftovers it no longer
 * uses (which can be deleted), and the host folders mounted from elsewhere.
 */
import { computed, getCurrentInstance, reactive, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import DkButton from "../ui/DkButton.vue";
import DkModal from "../ui/DkModal.vue";
import FileRow from "./FileRow.vue";
import type { ExternalMount, FileEntry, FolderState, StackVolume, TreeRow } from "./files";
import { useStackContext } from "./context";
import { formatBytes } from "./stackDetails";
import { volumeLink as volumePage } from "../volumes/volumes";

const ctx = useStackContext();
const { t } = useI18n();
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const root = getCurrentInstance()?.proxy?.$root as any;

/** Loaded folders by key: "" the stack folder, "data/apps" a folder in it, "ext:/mnt/media" a mounted one, "ext:/mnt/media\u0000sub" in it */
const folders = reactive<Record<string, FolderState>>({});
const open = reactive(new Set<string>());
const external = ref<ExternalMount[]>([]);
const volumes = ref<StackVolume[]>([]);

/**
 * A volume's page
 * @param name Volume
 * @param tab Tab to open
 * @returns Route
 */
function volumeLink(name: string, tab?: "backups") {
    return volumePage(name, ctx.endpoint, tab);
}

const rootPath = computed(() => folders[""]?.root ?? "");
const leftovers = computed(() => (folders[""]?.entries ?? []).filter(entry => entry.leftover).length);

/**
 * Key of a mounted folder from elsewhere
 * @param source Host path
 * @returns Key
 */
function extKey(source: string) {
    return `ext:${source}`;
}

/**
 * Key of a folder inside a root
 * @param base Root key
 * @param path Relative path
 * @returns Key
 */
function childKey(base: string, path: string) {
    return base === "" ? path : `${base}\u0000${path}`;
}

/**
 * Whether a folder is expanded
 * @param key Key
 * @returns Open
 */
function isOpen(key: string) {
    return open.has(key);
}

/**
 * Load one folder
 * @param key Key
 */
function load(key: string) {
    const [ base, rel = "" ] = key.startsWith("ext:") ? key.slice(4).split("\u0000") : [ "", key ];
    if (!folders[key]) {
        folders[key] = {
            loading: true,
            entries: null,
            error: "",
            root: "",
        };
    }
    // The reactive one: changes to it update the tree
    const state = folders[key];
    state.loading = true;
    root.emitAgent(ctx.endpoint, "stackFiles", ctx.stack.name, {
        path: rel,
        root: base,
    }, (res: { ok: boolean; msg?: string; root?: string; entries?: FileEntry[]; external?: ExternalMount[]; volumes?: StackVolume[] }) => {
        state.loading = false;
        if (res.ok) {
            state.entries = res.entries ?? [];
            state.root = res.root ?? "";
            state.error = "";
            if (key === "") {
                external.value = res.external ?? [];
                volumes.value = res.volumes ?? [];
            }
        } else {
            state.entries = state.entries ?? [];
            state.error = res.msg ?? t("loadFailed");
        }
    });
}

/** Load the open folders again */
function reload() {
    load("");
    for (const key of open) {
        load(key);
    }
}

watch(() => [ ctx.endpoint, ctx.stack.name ], () => {
    if (ctx.stack.name) {
        open.clear();
        for (const key of Object.keys(folders)) {
            delete folders[key];
        }
        load("");
    }
}, { immediate: true });

// The files changed on the host (a Git sync, a save elsewhere): show them again
watch(() => [ ctx.stack.composeYAML, ctx.stack.composeENV ], (value, old) => {
    if (ctx.stack.name && old && old.some(item => item !== undefined)) {
        reload();
    }
});

/**
 * Visible rows under a loaded folder, depth first
 * @param key Folder key
 * @param depth Depth of its entries
 * @returns Rows
 */
function rows(key: string, depth = 0): TreeRow[] {
    const base = key.startsWith("ext:") ? key.split("\u0000")[0] : "";
    const result: TreeRow[] = [];
    for (const entry of folders[key]?.entries ?? []) {
        const rowKey = childKey(base, entry.path);
        const expanded = open.has(rowKey);
        result.push({
            key: rowKey,
            entry,
            depth,
            expanded,
        });
        if (expanded) {
            result.push(...rows(rowKey, depth + 1));
        }
    }
    return result;
}

/**
 * Expand or collapse a folder row
 * @param row Row
 */
function toggle(row: TreeRow) {
    if (open.has(row.key)) {
        open.delete(row.key);
    } else {
        open.add(row.key);
        load(row.key);
    }
}

/**
 * Expand or collapse a folder mounted from elsewhere
 * @param source Host path
 */
function toggleExternal(source: string) {
    const key = extKey(source);
    if (open.has(key)) {
        open.delete(key);
    } else {
        open.add(key);
        load(key);
    }
}

// Delete
const deleteTarget = ref<FileEntry | null>(null);
const deleteConfirm = ref("");
const deleting = ref(false);

/**
 * Ask before deleting
 * @param entry Entry
 */
function askDelete(entry: FileEntry) {
    deleteConfirm.value = "";
    deleteTarget.value = entry;
}

/** Delete, once the name is typed for a folder */
function confirmDelete() {
    const entry = deleteTarget.value;
    if (!entry) {
        return;
    }
    if (entry.type === "dir" && deleteConfirm.value.trim() !== entry.name) {
        root.toastError(t("typeNameToConfirm", [ entry.name ]));
        return;
    }
    deleting.value = true;
    root.emitAgent(ctx.endpoint, "deleteStackPath", ctx.stack.name, entry.path, (res: { ok: boolean; msg?: string }) => {
        deleting.value = false;
        root.toastRes(res);
        if (res.ok) {
            deleteTarget.value = null;
            const parent = entry.path.includes("/") ? entry.path.slice(0, entry.path.lastIndexOf("/")) : "";
            open.delete(entry.path);
            load(parent);
        }
    });
}
</script>

<style scoped lang="scss">
.stack-files__root {
    overflow: hidden;
    min-width: 0;
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-xs);
    text-overflow: ellipsis;
    white-space: nowrap;
}

.stack-files__mono {
    font-family: var(--dk-font-mono);
}

.stack-files__note {
    margin: 0;
    padding: var(--dk-space-3) var(--dk-space-4);
    border-top: 1px solid var(--dk-color-border);
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-sm);
}

.file-tree {
    margin: 0;
    padding: var(--dk-space-1) 0;
    list-style: none;
}
</style>

<style lang="scss">
// Shared with FileRow
.file-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--dk-space-1) var(--dk-space-2);
    min-height: 36px;
    padding: var(--dk-space-1) var(--dk-space-4) var(--dk-space-1) calc(var(--dk-space-4) + var(--depth, 0) * 20px);

    &:hover {
        background-color: var(--dk-color-hover);
    }
}

.file-row--message {
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-sm);
}

.file-row__toggle {
    display: inline-flex;
    flex: none;
    align-items: center;
    justify-content: center;
    width: 20px;
    height: 20px;
    padding: 0;
    border: 0;
    border-radius: var(--dk-radius-xs);
    background: none;
    color: var(--dk-color-text-muted);
    font-size: 0.6875rem;

    &:hover {
        color: var(--dk-color-text-strong);
    }
}

.file-row__toggle--none {
    visibility: hidden;
}

.file-row__icon {
    flex: none;
    color: var(--dk-color-text-muted);
}

.file-row__name {
    color: var(--dk-color-text-strong);
    font-family: var(--dk-font-mono);
    font-size: var(--dk-font-size-sm);
    word-break: break-all;
}

.file-row__hint {
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-xs);
}

.stack-volume__name {
    color: var(--dk-color-text-strong);
    text-decoration: none;

    &:hover {
        color: var(--dk-color-accent-text);
        text-decoration: underline;
    }
}

.stack-volume__meta {
    display: flex;
    align-items: center;
    gap: var(--dk-space-3);
    margin-left: auto;
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-xs);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
}

.stack-volume__backups {
    color: var(--dk-color-accent-text);
    text-decoration: none;

    &:hover {
        text-decoration: underline;
    }
}

.file-badge {
    padding: 0 6px;
    border-radius: var(--dk-radius-pill);
    background: var(--dk-color-hover);
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-xs);
    font-weight: 500;
    white-space: nowrap;
}

.file-badge--mount {
    background: color-mix(in srgb, var(--dk-color-accent) 18%, transparent);
    color: var(--dk-color-accent-text);
}

.file-badge--leftover {
    background: color-mix(in srgb, var(--dk-color-warning, #d97706) 18%, transparent);
    color: var(--dk-color-text-strong);
}
</style>
