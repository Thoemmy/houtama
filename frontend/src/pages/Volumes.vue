<template>
    <div class="volumes-page">
        <header class="volumes-page__head">
            <h1 class="dk-page-title volumes-page__title">{{ $t("volumes") }}</h1>
            <HostPicker />
            <StorageSwitch v-if="$root?.isMobile" />
        </header>

        <FilterTiles v-model="filter" :tiles="tiles" :ariaLabel="$t('filterVolumes')" />

        <section class="dk-panel mb-4" aria-labelledby="volumes-title">
            <header class="dk-panel__head volumes-toolbar">
                <h2 id="volumes-title" class="visually-hidden">{{ $t("volumes") }}</h2>
                <div class="volumes-toolbar__search">
                    <font-awesome-icon icon="search" class="volumes-toolbar__search-icon" aria-hidden="true" />
                    <input v-model="search" type="search" class="form-control form-control-sm" :placeholder="$t('searchVolumes')" :aria-label="$t('searchVolumes')">
                </div>
                <span class="volumes-toolbar__hint">{{ $t("volumeSizesHint") }}</span>
                <template v-if="$root.can('editor')">
                    <DkButton v-if="selected.size > 0" size="sm" variant="danger" icon="trash" :disabled="!!working" @click="openBulk('selected')">{{ $t("removeSelected", [ selected.size ]) }}</DkButton>
                    <DkButton v-else-if="unusedCount > 0" size="sm" variant="outline-neutral" icon="broom" :disabled="!!working" @click="openBulk('unused')">{{ $t("removeUnusedVolumes", [ unusedCount ]) }}</DkButton>
                </template>
                <DkButton size="sm" variant="outline-neutral" icon="rotate" :disabled="loading" :title="$t('measureNow')" :aria-label="$t('measureNow')" @click="load(true)" />
                <DkButton v-if="$root.can('editor')" size="sm" variant="outline-neutral" icon="plus" @click="openCreate">{{ $t("createVolume") }}</DkButton>
            </header>

            <p v-if="loading && volumes.length === 0" class="dk-panel__empty">{{ $t("loading") }}</p>
            <p v-else-if="error" class="dk-panel__empty">{{ error }}</p>
            <p v-else-if="shown.length === 0" class="dk-panel__empty">{{ volumes.length === 0 ? $t("noVolumes") : $t("noMatchingVolumes") }}</p>

            <div v-else-if="!$root?.isMobile" class="volumes-table-wrap">
                <table class="volumes-table volumes-table--volumes">
                    <thead>
                        <tr>
                            <th scope="col" class="volumes-table__check">
                                <input type="checkbox" class="form-check-input" :checked="allSelected" :indeterminate="selected.size > 0 && !allSelected" :disabled="selectable.length === 0" :aria-label="$t('selectAllUnused')" @change="toggleAll">
                            </th>
                            <th v-for="col in columns" :key="col.key" scope="col" :class="{ num: col.key === 'size' }" :aria-sort="ariaSort(col.key)">
                                <button type="button" class="volumes-table__sort" @click="sortBy(col.key)">{{ col.label }} <font-awesome-icon :icon="sortIcon(col.key)" aria-hidden="true" /></button>
                            </th>
                            <th scope="col">{{ $t("mountedIn") }}</th>
                            <th scope="col" :aria-sort="ariaSort('backups')">
                                <button type="button" class="volumes-table__sort" @click="sortBy('backups')">{{ $t("backups") }} <font-awesome-icon :icon="sortIcon('backups')" aria-hidden="true" /></button>
                            </th>
                            <th scope="col"><span class="visually-hidden">{{ $t("actions") }}</span></th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr v-for="vol in shown" :key="vol.name" :class="{ 'volumes-table__row--selected': selected.has(vol.name) }" :data-volume="vol.name">
                            <td class="volumes-table__check">
                                <input
                                    type="checkbox"
                                    class="form-check-input"
                                    :checked="selected.has(vol.name)"
                                    :disabled="vol.status !== 'unused'"
                                    :title="vol.status !== 'unused' ? $t('removeVolumeInUse') : undefined"
                                    :aria-label="$t('selectVolume', [ vol.name ])"
                                    @change="toggleOne(vol.name)"
                                >
                            </td>
                            <th scope="row" class="volumes-table__name">
                                <VolumeName :volume="vol" :endpoint="endpoint" :to="volumeLink(vol.name, endpoint)" />
                            </th>
                            <td class="num">{{ vol.sizeBytes < 0 ? "—" : formatBytes(vol.sizeBytes) }}</td>
                            <td><MountStatus :status="vol.status" /></td>
                            <td class="volumes-table__mountpoint volumes-mono" :title="vol.mountpoint">{{ vol.mountpoint || "—" }}</td>
                            <td class="volumes-table__created" :title="vol.createdAt ? localDateTime(vol.createdAt) : ''">{{ vol.createdAt ? $t("timeAgo", [ ago(vol.createdAt) ]) : "—" }}</td>
                            <td><MountUsers :users="vol.users" :endpoint="endpoint" /></td>
                            <td>
                                <router-link :to="volumeLink(vol.name, endpoint, 'backups')" class="volumes-table__backups">
                                    <template v-if="vol.backups > 0">{{ $t("backupCount", [ vol.backups ], vol.backups) }} · {{ $t("timeAgo", [ ago(vol.lastBackup as string) ]) }}</template>
                                    <template v-else>{{ $t("noBackups") }}</template>
                                </router-link>
                            </td>
                            <td class="volumes-table__actions">
                                <DkButton v-if="$root.can('editor')" size="sm" variant="outline-neutral" icon="box-archive" :disabled="!!working" :title="$t('backUpNow')" :aria-label="`${$t('backUpNow')}: ${vol.name}`" @click="backup(vol)" />
                                <DkButton v-if="vol.status === 'unused' && $root.can('editor')" size="sm" variant="outline-neutral" icon="trash" :disabled="!!working" :title="$t('deleteVolume')" :aria-label="`${$t('deleteVolume')}: ${vol.name}`" @click="openDelete(vol)" />
                            </td>
                        </tr>
                    </tbody>
                </table>
            </div>

            <ul v-else class="volume-cards">
                <li v-for="vol in shown" :key="vol.name" class="volume-card">
                    <div class="volume-card__top">
                        <VolumeName :volume="vol" :endpoint="endpoint" :to="volumeLink(vol.name, endpoint)" />
                        <DkMenu align="end" size="sm" icon="ellipsis" :aria-label="$t('volumeActions', [ vol.name ])">
                            <DkMenuItem v-if="$root.can('editor')" icon="box-archive" :disabled="!!working" @click="backup(vol)">{{ $t("backUpNow") }}</DkMenuItem>
                            <DkMenuItem icon="folder-open" :to="volumeLink(vol.name, endpoint, 'files')">{{ $t("files") }}</DkMenuItem>
                            <DkMenuItem icon="clock-rotate-left" :to="volumeLink(vol.name, endpoint, 'backups')">{{ $t("backups") }}</DkMenuItem>
                            <DkMenuItem v-if="vol.status === 'unused' && $root.can('editor')" icon="trash" danger @click="openDelete(vol)">{{ $t("deleteVolume") }}</DkMenuItem>
                        </DkMenu>
                    </div>
                    <div class="volume-card__meta">
                        <MountStatus :status="vol.status" />
                        <span>{{ vol.sizeBytes < 0 ? "—" : formatBytes(vol.sizeBytes) }}</span>
                        <span v-if="vol.backups > 0">{{ $t("backupCount", [ vol.backups ], vol.backups) }}</span>
                    </div>
                    <MountUsers :users="vol.users" :endpoint="endpoint" />
                </li>
            </ul>
        </section>

        <!-- Host folders containers mount -->
        <section v-if="binds.length > 0" class="dk-panel" aria-labelledby="binds-title">
            <header class="dk-panel__head">
                <h2 id="binds-title" class="dk-panel__title">{{ $t("hostFolders") }} <span class="dk-panel__count">{{ binds.length }}</span></h2>
                <span class="dk-panel__hint">{{ $t("hostFoldersHint") }}</span>
            </header>
            <div v-if="!$root?.isMobile" class="volumes-table-wrap">
                <table class="volumes-table">
                    <thead>
                        <tr>
                            <th scope="col">{{ $t("hostPath") }}</th>
                            <th scope="col">{{ $t("Status") }}</th>
                            <th scope="col">{{ $t("mountedIn") }}</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr v-for="bind in binds" :key="bind.source">
                            <th scope="row" class="volumes-mono volumes-table__path">{{ bind.source }}</th>
                            <td><MountStatus :status="bind.status" /></td>
                            <td><MountUsers :users="bind.users" :endpoint="endpoint" /></td>
                        </tr>
                    </tbody>
                </table>
            </div>
            <ul v-else class="volume-cards">
                <li v-for="bind in binds" :key="bind.source" class="volume-card">
                    <div class="volume-card__top">
                        <span class="volumes-mono volumes-table__path">{{ bind.source }}</span>
                        <MountStatus :status="bind.status" />
                    </div>
                    <MountUsers :users="bind.users" :endpoint="endpoint" />
                </li>
            </ul>
        </section>

        <!-- Create -->
        <DkModal v-model="showCreate" :title="$t('createVolume')" :ok-title="$t('create')" keep-open-on-ok :busy="working === 'create'" @ok="createVolume">
            <form @submit.prevent="createVolume">
                <label for="volume-name" class="form-label">{{ $t("volumeName") }}</label>
                <input id="volume-name" v-model="newName" class="form-control volumes-mono" required pattern="[a-zA-Z0-9][a-zA-Z0-9_.\-]*" autocomplete="off">
                <p class="form-text mb-0">{{ $t("createVolumeHint") }}</p>
            </form>
        </DkModal>

        <!-- Delete: type the name, it deletes data -->
        <DkModal
            :model-value="!!deleteTarget"
            :title="$t('deleteVolume')"
            :ok-title="$t('deleteVolume')"
            ok-variant="danger"
            keep-open-on-ok
            :busy="working === 'delete'"
            @update:model-value="deleteTarget = $event ? deleteTarget : null"
            @ok="deleteVolume"
        >
            <i18n-t keypath="deleteVolumeMsg" tag="p">
                <template #name><code class="volumes-delete__name">{{ deleteTarget?.name }}</code></template>
                <template #size>{{ formatBytes(Math.max(0, deleteTarget?.sizeBytes ?? 0)) }}</template>
            </i18n-t>
            <p v-if="deleteTarget && deleteTarget.backups > 0" class="mb-3">{{ $t("deleteVolumeBackupsStay", [ deleteTarget.backups ], deleteTarget.backups) }}</p>
            <i18n-t keypath="typeNameToConfirm" tag="label" for="delete-confirm" class="form-label">
                <template #name><code class="volumes-delete__name">{{ deleteTarget?.name }}</code></template>
            </i18n-t>
            <input id="delete-confirm" v-model="deleteConfirm" class="form-control volumes-mono" autocomplete="off" @keydown.enter.prevent="deleteVolume">
        </DkModal>

        <!-- Remove several: the chosen ones, or every unused one -->
        <DkModal
            :model-value="!!bulk"
            :title="$t(bulk?.kind === 'unused' ? 'removeUnusedTitle' : 'removeSelectedTitle')"
            :ok-title="$t('removeVolumesOk', [ bulk?.names.length ?? 0 ])"
            ok-variant="danger"
            keep-open-on-ok
            :busy="working === 'bulk'"
            @update:model-value="bulk = $event ? bulk : null"
            @ok="removeBulk"
        >
            <p>{{ $t("removeVolumesMsg", [ bulk?.names.length ?? 0, formatBytes(bulk?.bytes ?? 0) ], bulk?.names.length ?? 0) }}</p>
            <ul class="volumes-bulk__list">
                <li v-for="volName in bulk?.names ?? []" :key="volName" class="volumes-mono">{{ volName }}</li>
            </ul>
            <p v-if="bulk?.kind === 'unused' && keptNamed > 0" id="volumes-kept-named">{{ $t("removeUnusedKeepsNamed", [ keptNamed ], keptNamed) }}</p>
            <p v-if="bulk && bulk.backups > 0" class="mb-0">{{ $t("removeVolumesBackupsStay", [ bulk.backups ], bulk.backups) }}</p>
        </DkModal>
    </div>
</template>

<script setup lang="ts">
/**
 * The volumes of a host: size, mount status, the containers and stacks
 * that mount them, their backups; creating, backing up and deleting
 * volumes. Below, the host folders containers mount.
 */
import { computed, getCurrentInstance, onBeforeUnmount, ref, watch } from "vue";
import { useRoute } from "vue-router";
import { useI18n } from "vue-i18n";
import DkButton from "../components/ui/DkButton.vue";
import DkMenu from "../components/ui/DkMenu.vue";
import DkMenuItem from "../components/ui/DkMenuItem.vue";
import DkModal from "../components/ui/DkModal.vue";
import HostPicker, { hostFromRoute } from "../components/HostPicker.vue";
import FilterTiles from "../components/FilterTiles.vue";
import VolumeName from "../components/volumes/VolumeName.vue";
import MountStatus from "../components/volumes/MountStatus.vue";
import MountUsers from "../components/volumes/MountUsers.vue";
import StorageSwitch from "../components/volumes/StorageSwitch.vue";
import { ago, volumeLink } from "../components/volumes/volumes";
import type { BindMount, VolumeInfo } from "../components/volumes/volumes";
import { formatBytes, localDateTime } from "../components/stack/stackDetails";

type Filter = "all" | "mounted" | "idle" | "unused" | "backedUp";
type SortKey = "name" | "size" | "status" | "mountpoint" | "created" | "backups";

const { t } = useI18n();
const route = useRoute();
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const root = getCurrentInstance()?.proxy?.$root as any;

const endpoint = computed(() => hostFromRoute(route.query.host));

const volumes = ref<VolumeInfo[]>([]);
const binds = ref<BindMount[]>([]);
const backupBytes = ref(0);
const loading = ref(false);
const error = ref("");
/** What runs now: create, delete, or the name of a volume being backed up */
const working = ref("");
let timer: ReturnType<typeof setTimeout> | undefined;

/**
 * Load the list, and again every minute
 * @param fresh Measure the sizes now
 */
function load(fresh = false) {
    clearTimeout(timer);
    loading.value = true;
    const key = endpoint.value;
    root.emitAgent(key, "volumeList", fresh, (res: { ok: boolean; msg?: string; volumes?: VolumeInfo[]; binds?: BindMount[]; backupBytes?: number }) => {
        if (key !== endpoint.value) {
            return;
        }
        loading.value = false;
        if (res.ok) {
            volumes.value = res.volumes ?? [];
            binds.value = res.binds ?? [];
            backupBytes.value = res.backupBytes ?? 0;
            error.value = "";
        } else {
            error.value = res.msg ?? t("loadFailed");
        }
        timer = setTimeout(load, 60 * 1000);
    });
}

watch(endpoint, () => {
    volumes.value = [];
    binds.value = [];
    load();
}, { immediate: true });
onBeforeUnmount(() => clearTimeout(timer));

// Filters
const filter = ref<Filter>("all");
// ?search= from a link (the Files tab of a stack)
const search = ref(typeof route.query.search === "string" ? route.query.search : "");
const sum = (list: VolumeInfo[]) => list.reduce((total, volume) => total + Math.max(0, volume.sizeBytes), 0);
const byStatus = (status: string) => volumes.value.filter(volume => volume.status === status);

const tiles = computed(() => {
    const backedUp = volumes.value.filter(volume => volume.backups > 0);
    const unused = byStatus("unused");
    return [
        {
            key: "all",
            label: t("allVolumes"),
            count: volumes.value.length,
            sub: formatBytes(sum(volumes.value)),
        },
        {
            key: "mounted",
            label: t("mountStatus_mounted"),
            count: byStatus("mounted").length,
            sub: formatBytes(sum(byStatus("mounted"))),
        },
        {
            key: "idle",
            label: t("mountStatus_idle"),
            count: byStatus("idle").length,
            sub: formatBytes(sum(byStatus("idle"))),
        },
        {
            key: "unused",
            label: t("mountStatus_unused"),
            count: unused.length,
            sub: formatBytes(sum(unused)),
            tone: unused.length > 0 ? "warning" as const : "" as const,
        },
        {
            key: "backedUp",
            label: t("backedUp"),
            count: backedUp.length,
            sub: t("backupsTake", [ formatBytes(backupBytes.value) ]),
        },
    ];
});

// Sorting
const sortKey = ref<SortKey>("name");
const sortDesc = ref(false);
const columns = computed(() => [
    { key: "name" as const,
        label: t("volume", 1) },
    { key: "size" as const,
        label: t("size") },
    { key: "status" as const,
        label: t("Status") },
    { key: "mountpoint" as const,
        label: t("mountpoint") },
    { key: "created" as const,
        label: t("created") },
]);
const statusOrder = { mounted: 0,
    idle: 1,
    unused: 2 };

/**
 * Sort by a column; again to turn the order around
 * @param key Column
 */
function sortBy(key: SortKey) {
    if (sortKey.value === key) {
        sortDesc.value = !sortDesc.value;
    } else {
        sortKey.value = key;
        // Biggest, newest, most backups first
        sortDesc.value = key === "size" || key === "created" || key === "backups";
    }
}

const ariaSort = (key: SortKey) => sortKey.value !== key ? "none" : sortDesc.value ? "descending" : "ascending";
const sortIcon = (key: SortKey) => sortKey.value !== key ? "sort" : sortDesc.value ? "sort-down" : "sort-up";

/**
 * Order of two volumes by the sort column
 * @param a Volume
 * @param b Volume
 * @returns Negative when a comes first
 */
function compare(a: VolumeInfo, b: VolumeInfo): number {
    switch (sortKey.value) {
        case "size":
            return a.sizeBytes - b.sizeBytes;
        case "status":
            return statusOrder[a.status] - statusOrder[b.status];
        case "mountpoint":
            return a.mountpoint.localeCompare(b.mountpoint);
        case "created":
            return (a.createdAt ?? "").localeCompare(b.createdAt ?? "");
        case "backups":
            return a.backups - b.backups || (a.lastBackup ?? "").localeCompare(b.lastBackup ?? "");
        default:
            return 0;
    }
}

const shown = computed(() => {
    const query = search.value.trim().toLowerCase();
    const direction = sortDesc.value ? -1 : 1;
    // Ties by name, A to Z
    return filtered(query).sort((a, b) => sortKey.value === "name" ? a.name.localeCompare(b.name) * direction : compare(a, b) * direction || a.name.localeCompare(b.name));
});

/**
 * Volumes the filter tile and the search let through
 * @param query Search text, lower case
 * @returns Volumes
 */
function filtered(query: string): VolumeInfo[] {
    return volumes.value.filter((volume) => {
        if (filter.value === "backedUp" ? volume.backups === 0 : filter.value !== "all" && volume.status !== filter.value) {
            return false;
        }
        if (query) {
            const text = [ volume.name, volume.project, ...volume.users.map(user => `${user.project} ${user.container} ${user.destination}`) ].join(" ").toLowerCase();
            return text.includes(query);
        }
        return true;
    });
}

// Choosing volumes to remove: only unused ones, Docker refuses the others
const selected = ref(new Set<string>());
const selectable = computed(() => shown.value.filter(volume => volume.status === "unused"));
const allSelected = computed(() => selectable.value.length > 0 && selectable.value.every(volume => selected.value.has(volume.name)));
// "Remove unused" spares named volumes of stacks that are down (backend/volumes.ts)
const prunable = computed(() => volumes.value.filter(volume => volume.prunable));
const unusedCount = computed(() => prunable.value.length);
const keptNamed = computed(() => byStatus("unused").length - prunable.value.length);

/**
 * Choose a volume, or drop it
 * @param name Volume
 */
function toggleOne(name: string) {
    const next = new Set(selected.value);
    if (!next.delete(name)) {
        next.add(name);
    }
    selected.value = next;
}

/** Choose every shown unused volume, or none */
function toggleAll() {
    selected.value = allSelected.value ? new Set() : new Set(selectable.value.map(volume => volume.name));
}

// Volumes that are gone, or now in use, drop out of the choice
watch(volumes, (list) => {
    const unused = new Set(list.filter(volume => volume.status === "unused").map(volume => volume.name));
    const next = new Set([ ...selected.value ].filter(name => unused.has(name)));
    if (next.size !== selected.value.size) {
        selected.value = next;
    }
});
watch(endpoint, () => {
    selected.value = new Set();
});

const bulk = ref<{ kind: "selected" | "unused"; names: string[]; bytes: number; backups: number } | null>(null);

/**
 * Ask before removing several volumes
 * @param kind The chosen ones, or every unused one
 */
function openBulk(kind: "selected" | "unused") {
    const list = kind === "unused" ? prunable.value : volumes.value.filter(volume => selected.value.has(volume.name));
    if (list.length === 0) {
        return;
    }
    bulk.value = { kind,
        names: list.map(volume => volume.name),
        bytes: sum(list),
        backups: list.reduce((total, volume) => total + volume.backups, 0) };
}

/** Remove them */
function removeBulk() {
    const target = bulk.value;
    if (!target) {
        return;
    }
    working.value = "bulk";
    const names = target.kind === "unused" ? "unused" : target.names;
    root.emitAgent(endpoint.value, "removeVolumes", names, (res: { ok: boolean; msg?: string; removed?: string[]; freedBytes?: number; failed?: { name: string; msg: string }[] }) => {
        working.value = "";
        if (!res.ok) {
            root.toastRes(res);
            return;
        }
        bulk.value = null;
        selected.value = new Set();
        if ((res.removed?.length ?? 0) > 0) {
            root.toastSuccess(t("removedVolumes", [ res.removed?.length ?? 0, formatBytes(res.freedBytes ?? 0) ], res.removed?.length ?? 0));
        }
        for (const failure of res.failed ?? []) {
            root.toastError(`${failure.name}: ${failure.msg}`);
        }
        load(true);
    });
}

// Create
const showCreate = ref(false);
const newName = ref("");

/** Open the create dialog */
function openCreate() {
    newName.value = "";
    showCreate.value = true;
}

/** Create the volume in the dialog */
function createVolume() {
    const name = newName.value.trim();
    if (!/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(name)) {
        root.toastError(t("invalidVolumeName"));
        return;
    }
    working.value = "create";
    root.emitAgent(endpoint.value, "createVolume", name, (res: { ok: boolean; msg?: string }) => {
        working.value = "";
        root.toastRes(res);
        if (res.ok) {
            showCreate.value = false;
            load(true);
        }
    });
}

// Delete
const deleteTarget = ref<VolumeInfo | null>(null);
const deleteConfirm = ref("");

/**
 * Open the delete dialog
 * @param volume Volume
 */
function openDelete(volume: VolumeInfo) {
    deleteConfirm.value = "";
    deleteTarget.value = volume;
}

/** Delete once the name is typed */
function deleteVolume() {
    const volume = deleteTarget.value;
    if (!volume) {
        return;
    }
    if (deleteConfirm.value.trim() !== volume.name) {
        root.toastError(t("typeNameToConfirm", [ volume.name ]));
        return;
    }
    working.value = "delete";
    root.emitAgent(endpoint.value, "removeVolume", volume.name, (res: { ok: boolean; msg?: string }) => {
        working.value = "";
        root.toastRes(res);
        if (res.ok) {
            deleteTarget.value = null;
            load(true);
        }
    });
}

// Backups
/**
 * Back up a volume now
 * @param volume Volume
 */
function backup(volume: VolumeInfo) {
    working.value = volume.name;
    root.toastSuccess(t("backingUp", [ volume.name ]));
    root.emitAgent(endpoint.value, "backupVolume", volume.name, (res: { ok: boolean; msg?: string; backup?: { sizeBytes: number } }) => {
        working.value = "";
        if (res.ok) {
            root.toastSuccess(t("backedUpVolume", [ volume.name, formatBytes(res.backup?.sizeBytes ?? 0) ]));
            load();
        } else {
            root.toastRes(res);
        }
    });
}
</script>

<style scoped lang="scss">

.volumes-page__head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--dk-space-3) var(--dk-space-4);
    margin-bottom: var(--dk-space-4);
}

.volumes-page__title {
    margin: 0;
    font-size: var(--dk-font-size-xl, 1.5rem);
}

.volumes-toolbar {
    flex-wrap: wrap;
}

.volumes-toolbar__search {
    position: relative;
    flex: 0 1 280px;

    input {
        padding-left: 28px;
    }

    @media (max-width: 575.98px) {
        flex: 1 1 100%;
    }
}

.volumes-toolbar__search-icon {
    position: absolute;
    top: 50%;
    left: 10px;
    transform: translateY(-50%);
    color: var(--dk-color-placeholder);
    font-size: var(--dk-font-size-xs);
}

.volumes-toolbar__hint {
    margin-left: auto;
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-xs);

    @media (max-width: 575.98px) {
        display: none;
    }
}

// A narrow window scrolls the table inside its panel, not the page; the
// wrapper is also the containing block of the visually hidden header text
.volumes-table-wrap {
    position: relative;
    overflow-x: auto;
}

.volumes-table {
    width: 100%;
    border-collapse: collapse;
    font-size: var(--dk-font-size-md);

    th,
    td {
        padding: var(--dk-space-3) var(--dk-space-4);
        border-top: 1px solid var(--dk-color-border);
        text-align: left;
        vertical-align: middle;
    }

    thead th {
        padding-top: var(--dk-space-2);
        padding-bottom: var(--dk-space-2);
        color: var(--dk-color-text-muted);
        font-size: var(--dk-font-size-xs);
        font-weight: 500;
        white-space: nowrap;
    }

    tbody tr:hover {
        background-color: var(--dk-color-hover);
    }

    .num {
        font-variant-numeric: tabular-nums;
        text-align: right;
        white-space: nowrap;
    }
}

.volumes-table__name {
    min-width: 14rem;
    max-width: 320px;
    font-weight: normal;
}

.volumes-table__path {
    color: var(--dk-color-text-strong);
    font-size: var(--dk-font-size-sm);
    font-weight: 500;
    word-break: break-all;
}

.volumes-table__sort {
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    white-space: nowrap;

    svg {
        margin-left: 2px;
        opacity: 0.6;
    }
}

.volumes-table__check {
    width: 1%;
    padding-right: 0 !important;
}

.volumes-table__row--selected {
    background: var(--dk-color-selected);
}

.volumes-table__mountpoint {
    max-width: 240px;
    overflow: hidden;
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-xs);
    text-overflow: ellipsis;
    white-space: nowrap;
}

.volumes-table__created {
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-sm);
    white-space: nowrap;
}

.volumes-bulk__list {
    max-height: 200px;
    margin-bottom: var(--dk-space-3);
    padding-left: var(--dk-space-4);
    overflow: auto;
    font-size: var(--dk-font-size-sm);
}

.volumes-table__backups {
    color: var(--dk-color-accent-text);
    font-size: var(--dk-font-size-sm);
    text-decoration: none;
    white-space: nowrap;

    &:hover {
        text-decoration: underline;
    }
}

.volumes-table__actions {
    width: 1%;
    text-align: right;
    white-space: nowrap;

    :deep(.btn) + :deep(.btn) {
        margin-left: var(--dk-space-1);
    }
}

.volumes-delete__name {
    padding: 1px 5px;
    border-radius: var(--dk-radius-sm);
    background: var(--dk-color-hover);
    color: var(--dk-color-text-strong);
    font-size: 0.9em;
    word-break: break-all;
    user-select: all;
}

.volumes-mono {
    font-family: var(--dk-font-mono);
}

.volume-cards {
    margin: 0;
    padding: var(--dk-space-3);
    list-style: none;
}

.volume-card {
    display: flex;
    flex-direction: column;
    gap: var(--dk-space-2);
    padding: var(--dk-space-3);
    border: 1px solid var(--dk-color-border);
    border-radius: var(--dk-radius-sm);

    & + & {
        margin-top: var(--dk-space-2);
    }
}

.volume-card__top {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--dk-space-3);
    min-width: 0;
}

.volume-card__meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--dk-space-3);
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-xs);
}
</style>
