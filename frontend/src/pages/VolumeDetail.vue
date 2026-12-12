<template>
    <div class="volume-page">
        <router-link v-if="$root.isMobile" :to="listLink" class="volume-page__back">
            <font-awesome-icon icon="arrow-left" aria-hidden="true" /> {{ $t("volumes") }}
        </router-link>

        <header class="volume-page__head">
            <div class="volume-page__title-wrap">
                <h1 class="volume-page__title">{{ name }}</h1>
                <div v-if="volume" class="volume-page__badges">
                    <MountStatus :status="volume.status" />
                    <router-link v-if="volume.project && stackKnown" :to="stackLink(volume.project, endpoint)" class="volume-page__badge volume-page__badge--stack">
                        <font-awesome-icon icon="layer-group" aria-hidden="true" /> {{ volume.project }}
                    </router-link>
                    <span v-else-if="volume.project" class="volume-page__badge">{{ volume.project }}</span>
                    <span v-if="volume.anonymous" class="volume-page__badge">{{ $t("anonymous") }}</span>
                </div>
            </div>
            <div v-if="volume && $root.can('editor')" class="volume-page__actions">
                <DkButton size="sm" variant="outline-neutral" icon="box-archive" :loading="working === 'backup'" :disabled="!!working" @click="backup">{{ $t("backUpNow") }}</DkButton>
                <DkButton
                    size="sm"
                    variant="outline-neutral"
                    icon="trash"
                    :disabled="!!working || volume.status !== 'unused'"
                    :title="volume.status !== 'unused' ? $t('removeVolumeInUse') : undefined"
                    @click="openDelete"
                >
                    {{ $t("deleteVolume") }}
                </DkButton>
            </div>
        </header>

        <p v-if="error" class="dk-panel dk-panel__empty">{{ error }}</p>
        <p v-else-if="!volume" class="dk-panel dk-panel__empty">{{ $t("loading") }}</p>
        <template v-else>
            <PageTabs v-model="tab" :tabs="tabs" id-prefix="volume" :aria-label="$t('volumeSections')" />

            <!-- Overview -->
            <div v-if="tab === 'overview'" id="volume-panel-overview" role="tabpanel" aria-labelledby="volume-tab-overview" class="volume-overview">
                <section class="dk-panel" aria-labelledby="volume-facts-title">
                    <header class="dk-panel__head">
                        <h2 id="volume-facts-title" class="dk-panel__title">{{ $t("details") }}</h2>
                    </header>
                    <dl class="volume-facts">
                        <div>
                            <dt>{{ $t("size") }}</dt>
                            <dd>{{ volume.sizeBytes < 0 ? "—" : formatBytes(volume.sizeBytes) }}</dd>
                        </div>
                        <div>
                            <dt>{{ $t("created") }}</dt>
                            <dd :title="volume.createdAt">{{ volume.createdAt ? localDateTime(volume.createdAt) : "—" }}</dd>
                        </div>
                        <div>
                            <dt>{{ $t("driver") }}</dt>
                            <dd>{{ volume.driver || "—" }}</dd>
                        </div>
                        <div>
                            <dt>{{ $t("scope") }}</dt>
                            <dd>{{ volume.scope || "—" }}</dd>
                        </div>
                        <div class="volume-facts__wide">
                            <dt>{{ $t("mountpoint") }}</dt>
                            <dd class="volume-page__mono volume-facts__path">
                                {{ volume.mountpoint || "—" }}
                                <button v-if="volume.mountpoint" type="button" class="volume-facts__copy" :title="$t('copy')" :aria-label="$t('copyMountpoint')" @click="copy(volume.mountpoint)">
                                    <font-awesome-icon icon="copy" aria-hidden="true" />
                                </button>
                            </dd>
                        </div>
                        <div>
                            <dt>{{ $t("backups") }}</dt>
                            <dd>
                                <router-link :to="volumeLink(volume.name, endpoint, 'backups')" class="volume-page__link">
                                    <template v-if="volume.backups > 0">{{ $t("backupCount", [ volume.backups ], volume.backups) }} · {{ $t("timeAgo", [ ago(volume.lastBackup) ]) }}</template>
                                    <template v-else>{{ $t("noBackups") }}</template>
                                </router-link>
                            </dd>
                        </div>
                    </dl>
                </section>

                <section class="dk-panel" aria-labelledby="volume-users-title">
                    <header class="dk-panel__head">
                        <h2 id="volume-users-title" class="dk-panel__title">{{ $t("mountedIn") }} <span class="dk-panel__count">{{ volume.users.length }}</span></h2>
                    </header>
                    <p v-if="volume.users.length === 0" class="dk-panel__empty">{{ $t("volumeNoContainers") }}</p>
                    <table v-else class="volume-table">
                        <thead>
                            <tr>
                                <th scope="col">{{ $t("container", 1) }}</th>
                                <th scope="col">{{ $t("pathInContainer") }}</th>
                                <th scope="col">{{ $t("Status") }}</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-for="user in volume.users" :key="user.container + user.destination">
                                <th scope="row">
                                    <router-link v-if="user.project && knownStack(user.project)" :to="stackLink(user.project, endpoint)" class="volume-page__link">{{ user.container }}</router-link>
                                    <span v-else>{{ user.container }}</span>
                                    <span v-if="user.project" class="volume-page__sub">{{ user.project }}</span>
                                </th>
                                <td class="volume-page__mono">
                                    {{ user.destination }}
                                    <span v-if="user.readOnly" class="volume-page__badge">{{ $t("readOnly") }}</span>
                                </td>
                                <td>
                                    <span class="volume-page__state" :class="{ 'volume-page__state--on': user.running }">{{ $t(user.running ? "containerRunning" : "containerStopped") }}</span>
                                </td>
                            </tr>
                        </tbody>
                    </table>
                </section>

                <section class="dk-panel" aria-labelledby="volume-labels-title">
                    <header class="dk-panel__head">
                        <h2 id="volume-labels-title" class="dk-panel__title">{{ $t("labels") }} <span class="dk-panel__count">{{ labelList.length }}</span></h2>
                    </header>
                    <p v-if="labelList.length === 0" class="dk-panel__empty">{{ $t("noLabels") }}</p>
                    <dl v-else class="volume-pairs">
                        <div v-for="[ key, value ] in labelList" :key="key">
                            <dt class="volume-page__mono">{{ key }}</dt>
                            <dd class="volume-page__mono">{{ value }}</dd>
                        </div>
                    </dl>
                </section>

                <section v-if="optionList.length > 0" class="dk-panel" aria-labelledby="volume-options-title">
                    <header class="dk-panel__head">
                        <h2 id="volume-options-title" class="dk-panel__title">{{ $t("driverOptions") }}</h2>
                    </header>
                    <dl class="volume-pairs">
                        <div v-for="[ key, value ] in optionList" :key="key">
                            <dt class="volume-page__mono">{{ key }}</dt>
                            <dd class="volume-page__mono">{{ value }}</dd>
                        </div>
                    </dl>
                </section>
            </div>

            <!-- Files -->
            <div v-else-if="tab === 'files'" id="volume-panel-files" role="tabpanel" aria-labelledby="volume-tab-files">
                <VolumeFiles :volume="volume" :endpoint="endpoint" @changed="sizeStale = true" />
            </div>

            <!-- Backups -->
            <div v-else id="volume-panel-backups" role="tabpanel" aria-labelledby="volume-tab-backups">
                <VolumeBackups :key="backupsKey" :volume="volume" :endpoint="endpoint" @changed="load()" />
            </div>
        </template>

        <!-- Remove: type the name, it deletes data -->
        <DkModal
            :model-value="showDelete"
            :title="$t('deleteVolume')"
            :ok-title="$t('deleteVolume')"
            ok-variant="danger"
            keep-open-on-ok
            :busy="working === 'delete'"
            @update:model-value="showDelete = $event"
            @ok="deleteVolume"
        >
            <i18n-t keypath="deleteVolumeMsg" tag="p">
                <template #name><code class="volume-page__code">{{ name }}</code></template>
                <template #size>{{ formatBytes(Math.max(0, volume?.sizeBytes ?? 0)) }}</template>
            </i18n-t>
            <p v-if="volume && volume.backups > 0" class="mb-3">{{ $t("deleteVolumeBackupsStay", [ volume.backups ], volume.backups) }}</p>
            <i18n-t keypath="typeNameToConfirm" tag="label" for="volume-delete-confirm" class="form-label">
                <template #name><code class="volume-page__code">{{ name }}</code></template>
            </i18n-t>
            <input id="volume-delete-confirm" v-model="deleteConfirm" class="form-control volume-page__mono" autocomplete="off" @keydown.enter.prevent="deleteVolume">
        </DkModal>
    </div>
</template>

<script setup lang="ts">
/**
 * One volume: its details and the containers using it (Overview), the
 * files inside it (Files) and its backups (Backups). The tab is in ?tab=.
 */
import { computed, getCurrentInstance, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useI18n } from "vue-i18n";
import DkButton from "../components/ui/DkButton.vue";
import DkModal from "../components/ui/DkModal.vue";
import PageTabs from "../components/PageTabs.vue";
import { hostFromRoute } from "../components/HostPicker.vue";
import MountStatus from "../components/volumes/MountStatus.vue";
import VolumeFiles from "../components/volumes/VolumeFiles.vue";
import VolumeBackups from "../components/volumes/VolumeBackups.vue";
import { ago, stackLink, volumeLink } from "../components/volumes/volumes";
import type { VolumeInfo } from "../components/volumes/volumes";
import { formatBytes, localDateTime } from "../components/stack/stackDetails";

type Tab = "overview" | "files" | "backups";

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const root = getCurrentInstance()?.proxy?.$root as any;

const name = computed(() => String(route.params.name ?? ""));
const endpoint = computed(() => hostFromRoute(route.query.host));
const listLink = computed(() => ({ path: "/volumes",
    query: endpoint.value ? { host: endpoint.value } : {} }));

const tabs = computed(() => [
    { value: "overview",
        label: t("overview") },
    { value: "files",
        label: t("files") },
    { value: "backups",
        label: t("backups") },
]);

const tab = computed<Tab>({
    get: () => (route.query.tab === "files" || route.query.tab === "backups" ? route.query.tab : "overview"),
    set: (value) => {
        const query = { ...route.query };
        if (value === "overview") {
            delete query.tab;
        } else {
            query.tab = value;
        }
        router.replace({ query });
    },
});

const volume = ref<VolumeInfo | null>(null);
const error = ref("");
const working = ref("");
/** Files changed: measure the size again when going back to the overview */
const sizeStale = ref(false);
/** Remounts the backups panel after "Back up now" in the header */
const backupsKey = ref(0);

/** Load the volume */
function load() {
    const key = `${endpoint.value}/${name.value}`;
    root.emitAgent(endpoint.value, "volumeDetail", name.value, (res: { ok: boolean; msg?: string; volume?: VolumeInfo }) => {
        if (key !== `${endpoint.value}/${name.value}`) {
            return;
        }
        if (res.ok && res.volume) {
            volume.value = res.volume;
            error.value = "";
        } else {
            error.value = res.msg ?? t("loadFailed");
        }
    });
}

watch([ name, endpoint ], () => {
    volume.value = null;
    error.value = "";
    load();
}, { immediate: true });

watch(tab, (value) => {
    if (value === "overview" && sizeStale.value) {
        sizeStale.value = false;
        load();
    }
});

const knownStack = (project: string) => Object.prototype.hasOwnProperty.call(root.completeStackList ?? {}, `${project}_${endpoint.value}`);
const stackKnown = computed(() => !!volume.value?.project && knownStack(volume.value.project));
const labelList = computed(() => Object.entries(volume.value?.labels ?? {}).sort(([ a ], [ b ]) => a.localeCompare(b)));
const optionList = computed(() => Object.entries(volume.value?.options ?? {}));

/**
 * Copy text
 * @param text Text
 */
function copy(text: string) {
    navigator.clipboard?.writeText(text).then(() => root.toastSuccess(t("copied")), () => root.toastError(t("copyFailed")));
}

/** Back up now */
function backup() {
    working.value = "backup";
    root.toastSuccess(t("backingUp", [ name.value ]));
    root.emitAgent(endpoint.value, "backupVolume", name.value, (res: { ok: boolean; msg?: string; backup?: { sizeBytes: number } }) => {
        working.value = "";
        if (res.ok) {
            root.toastSuccess(t("backedUpVolume", [ name.value, formatBytes(res.backup?.sizeBytes ?? 0) ]));
            backupsKey.value++;
            load();
        } else {
            root.toastRes(res);
        }
    });
}

// Remove
const showDelete = ref(false);
const deleteConfirm = ref("");

/** Open the remove dialog */
function openDelete() {
    deleteConfirm.value = "";
    showDelete.value = true;
}

/** Remove once the name is typed, then back to the list */
function deleteVolume() {
    if (deleteConfirm.value.trim() !== name.value) {
        root.toastError(t("typeNameToConfirm", [ name.value ]));
        return;
    }
    working.value = "delete";
    root.emitAgent(endpoint.value, "removeVolume", name.value, (res: { ok: boolean; msg?: string }) => {
        working.value = "";
        root.toastRes(res);
        if (res.ok) {
            showDelete.value = false;
            router.push(listLink.value);
        }
    });
}
</script>

<style scoped lang="scss">
.volume-page__back {
    display: inline-flex;
    align-items: center;
    gap: var(--dk-space-2);
    margin-bottom: var(--dk-space-3);
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-sm);
    text-decoration: none;

    &:hover {
        color: var(--dk-color-text-strong);
    }
}

.volume-page__head {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--dk-space-3) var(--dk-space-4);
    margin-bottom: var(--dk-space-4);
}

.volume-page__title-wrap {
    min-width: 0;
}

.volume-page__title {
    margin: 0 0 var(--dk-space-2);
    color: var(--dk-color-text-strong);
    font-size: var(--dk-font-size-xl);
    font-weight: 500;
    letter-spacing: -0.01em;
    word-break: break-all;
}

.volume-page__badges {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--dk-space-2);
}

.volume-page__badge {
    padding: 0 6px;
    border-radius: var(--dk-radius-pill);
    background: var(--dk-color-hover);
    color: var(--dk-color-text-muted);
    font-family: var(--dk-font-sans, inherit);
    font-size: var(--dk-font-size-xs);
    font-weight: 500;
    text-decoration: none;
    white-space: nowrap;
}

a.volume-page__badge--stack:hover {
    color: var(--dk-color-accent-text);
    text-decoration: underline;
}

.volume-page__actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--dk-space-2);
}

.volume-page__mono {
    font-family: var(--dk-font-mono);
    font-size: var(--dk-font-size-sm);
}

.volume-page__code {
    padding: 1px 5px;
    border-radius: var(--dk-radius-sm);
    background: var(--dk-color-hover);
    color: var(--dk-color-text-strong);
    font-size: 0.9em;
    word-break: break-all;
    user-select: all;
}

.volume-page__link {
    color: var(--dk-color-accent-text);
    text-decoration: none;

    &:hover {
        text-decoration: underline;
    }
}

.volume-page__sub {
    display: block;
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-xs);
    font-weight: normal;
}

.volume-page__state {
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-sm);

    &::before {
        display: inline-block;
        width: 7px;
        height: 7px;
        margin-right: var(--dk-space-2);
        border-radius: 50%;
        background: var(--dk-color-status-exited);
        content: "";
    }
}

.volume-page__state--on::before {
    background: var(--dk-color-status-active);
}

.volume-overview {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--dk-space-4);
    align-items: start;

    @media (max-width: 991.98px) {
        grid-template-columns: minmax(0, 1fr);
    }
}

.volume-facts {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--dk-space-3) var(--dk-space-4);
    margin: 0;
    padding: var(--dk-space-4);

    dt {
        margin-bottom: 2px;
        color: var(--dk-color-text-muted);
        font-size: var(--dk-font-size-xs);
        font-weight: 500;
    }

    dd {
        margin: 0;
        color: var(--dk-color-text-strong);
    }
}

.volume-facts__wide {
    grid-column: 1 / -1;
}

.volume-facts__path {
    display: flex;
    align-items: flex-start;
    gap: var(--dk-space-2);
    word-break: break-all;
}

.volume-facts__copy {
    flex: none;
    padding: 0 4px;
    border: 0;
    border-radius: var(--dk-radius-xs);
    background: none;
    color: var(--dk-color-text-muted);

    &:hover,
    &:focus-visible {
        color: var(--dk-color-text-strong);
    }
}

.volume-table {
    width: 100%;
    border-collapse: collapse;
    font-size: var(--dk-font-size-md);

    th,
    td {
        padding: var(--dk-space-2) var(--dk-space-4);
        border-top: 1px solid var(--dk-color-border);
        text-align: left;
        vertical-align: middle;
        word-break: break-word;
    }

    thead th {
        color: var(--dk-color-text-muted);
        font-size: var(--dk-font-size-xs);
        font-weight: 500;
        white-space: nowrap;
    }

    tbody th {
        font-weight: 500;
    }
}

.volume-pairs {
    margin: 0;
    padding: var(--dk-space-2) 0;

    > div {
        display: grid;
        grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
        gap: var(--dk-space-3);
        padding: var(--dk-space-2) var(--dk-space-4);

        & + div {
            border-top: 1px solid var(--dk-color-border);
        }
    }

    dt {
        color: var(--dk-color-text-muted);
        font-weight: normal;
        word-break: break-all;
    }

    dd {
        margin: 0;
        color: var(--dk-color-text-strong);
        word-break: break-all;
    }
}
</style>
