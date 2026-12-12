<template>
    <div class="images-page">
        <header class="images-page__head">
            <h1 class="dk-page-title images-page__title">{{ $t("images") }}</h1>
            <HostPicker />
        </header>

        <!-- Figures that are also the filters -->
        <FilterTiles v-model="filter" :tiles="tiles" :ariaLabel="$t('filterImages')" />

        <section class="dk-panel">
            <header class="dk-panel__head images-toolbar">
                <div class="images-toolbar__search">
                    <font-awesome-icon icon="search" class="images-toolbar__search-icon" aria-hidden="true" />
                    <input v-model="search" type="search" class="form-control form-control-sm" :placeholder="$t('searchImages')" :aria-label="$t('searchImages')">
                </div>
                <span class="images-toolbar__checked">
                    <template v-if="checkedAt">{{ $t("updatesCheckedAgo", [ ago(checkedAt) ]) }}</template>
                    <template v-else>{{ $t("updatesNotChecked") }}</template>
                </span>
                <DkButton v-if="$root.can('editor')" id="upd-check" size="sm" variant="outline-neutral" icon="arrows-rotate" :loading="checking" :disabled="checking" @click="checkUpdates">{{ checking ? $t("checkingForUpdates") : $t("updCheckButton") }}</DkButton>
                <DkButton v-if="sigOn && $root.can('editor')" id="sig-check-all" size="sm" variant="outline-neutral" icon="certificate" :loading="sigStarting" :disabled="sigBusy" @click="checkSignatures('all')">{{ sigBusy ? $t("sigProgress", [ sigRemaining ]) : $t("sigCheckAll") }}</DkButton>
                <DkButton v-if="scansOn && $root.can('editor')" id="scan-all" size="sm" variant="outline-neutral" icon="shield-halved" :loading="scanStarting === 'all'" :disabled="scansBusy" @click="scan('all')">{{ scansBusy ? $t("scanProgress", [ scanRemaining ]) : $t("scanAll") }}</DkButton>
                <DkButton v-if="scansOn" size="sm" variant="outline-neutral" icon="chart-line" class="images-security-link" :to="{ path: '/security', query: endpoint ? { host: endpoint } : {} }">{{ $t("securityOpen") }}</DkButton>
                <DkMenu v-if="$root.can('editor')" :label="$t('cleanUp')" icon="broom" size="sm" align="end" variant="outline-neutral">
                    <DkMenuItem icon="trash" :disabled="danglingImages.length === 0" @click="askPrune(false)">
                        {{ $t("removeDangling") }} · {{ formatBytes(sum(danglingImages)) }}
                    </DkMenuItem>
                    <DkMenuItem icon="trash" :disabled="unusedImages.length === 0" @click="askPrune(true)">
                        {{ $t("removeAllUnused") }} · {{ formatBytes(sum(unusedImages)) }}
                    </DkMenuItem>
                </DkMenu>
            </header>

            <p v-if="loading && images.length === 0" class="dk-panel__empty">{{ $t("loading") }}</p>
            <p v-else-if="error" class="dk-panel__empty">{{ error }}</p>
            <p v-else-if="shown.length === 0" class="dk-panel__empty">{{ images.length === 0 ? $t("noImages") : $t("noMatchingImages") }}</p>
            <!-- Desktop: table -->
            <div v-else-if="!$root?.isMobile" class="images-table-wrap">
                <table class="images-table" :style="{ minWidth: `${tableMinRem}rem` }">
                    <colgroup>
                        <col class="images-col--name">
                        <col class="images-col--size">
                        <col class="images-col--created">
                        <col v-if="scansOn" class="images-col--vulns">
                        <col v-if="sigOn" class="images-col--sig">
                        <col class="images-col--update">
                        <col class="images-col--users">
                        <col class="images-col--actions">
                    </colgroup>
                    <thead>
                        <tr>
                            <th scope="col" :aria-sort="ariaSort('name')">
                                <button type="button" class="images-table__sort" @click="sortBy('name')">{{ $t("image") }} <font-awesome-icon :icon="sortIcon('name')" aria-hidden="true" /></button>
                            </th>
                            <th scope="col" class="num" :aria-sort="ariaSort('size')">
                                <button type="button" class="images-table__sort" @click="sortBy('size')">{{ $t("size") }} <font-awesome-icon :icon="sortIcon('size')" aria-hidden="true" /></button>
                            </th>
                            <th scope="col" :aria-sort="ariaSort('created')">
                                <button type="button" class="images-table__sort" @click="sortBy('created')">{{ $t("created") }} <font-awesome-icon :icon="sortIcon('created')" aria-hidden="true" /></button>
                            </th>
                            <th v-if="scansOn" scope="col" :aria-sort="ariaSort('vulns')">
                                <button type="button" class="images-table__sort" @click="sortBy('vulns')">{{ $t("vulnerabilities") }} <font-awesome-icon :icon="sortIcon('vulns')" aria-hidden="true" /></button>
                            </th>
                            <th v-if="sigOn" scope="col">{{ $t("signature") }}</th>
                            <th scope="col">{{ $t("updColumn") }}</th>
                            <th scope="col">{{ $t("usedBy") }}</th>
                            <th scope="col"><span class="visually-hidden">{{ $t("actions") }}</span></th>
                        </tr>
                    </thead>
                    <tbody>
                        <template v-for="row in rows" :key="row.key">
                            <tr v-if="row.kind === 'group'" class="images-group" :class="{ 'images-group--open': isOpen(row.group) }">
                                <th scope="row" class="images-table__name">
                                    <div class="images-group__name">
                                        <button
                                            type="button"
                                            class="images-group__toggle"
                                            :aria-expanded="isOpen(row.group) ? 'true' : 'false'"
                                            :aria-label="$t('imageGroupToggle', [ row.group.repo ])"
                                            @click="toggle(row.group)"
                                        >
                                            <font-awesome-icon :icon="isOpen(row.group) ? 'chevron-down' : 'chevron-right'" aria-hidden="true" />
                                        </button>
                                        <div>
                                            <div class="images-group__line">
                                                <button type="button" class="images-group__repo" @click="toggle(row.group)">{{ row.group.repo }}</button>
                                                <span class="images-group__count">{{ $t("imageVersions", [ row.group.images.length ]) }}</span>
                                            </div>
                                            <div class="images-group__tags">
                                                <span v-for="tag in groupTags(row.group).slice(0, 6)" :key="tag" class="images-group__tag">{{ tag }}</span>
                                                <span v-if="groupTags(row.group).length > 6" class="images-muted">+{{ groupTags(row.group).length - 6 }}</span>
                                            </div>
                                        </div>
                                    </div>
                                </th>
                                <td class="num">{{ formatBytes(sum(row.group.images)) }}</td>
                                <td :title="newest(row.group).createdAt ? localDateTime(newest(row.group).createdAt) : $t('createdUnknown')">{{ newest(row.group).createdAt ? ago(newest(row.group).createdAt) : "—" }}</td>
                                <td v-if="scansOn"><ScanCell :state="stateOf(newest(row.group))" :summary="scans[newest(row.group).id]" :error="scanStatus?.errors[newest(row.group).id]" :name="displayName(newest(row.group))" @open="findings = newest(row.group)" /></td>
                                <td v-if="sigOn" class="images-table__sig"><SignatureBadge :signature="signatures[newest(row.group).id]" :checking="sigQueued(newest(row.group))" /></td>
                                <td class="images-table__update"><UpdateCell :info="newest(row.group).updateInfo" /></td>
                                <td class="images-group__users">{{ groupUsage(row.group) }}</td>
                                <td class="images-table__actions">
                                    <DkMenu v-if="$root.can('editor')" class="images-group__menu" size="sm" variant="outline-neutral" icon="ellipsis" align="end" floating :aria-label="`${$t('actions')}: ${row.group.repo}`">
                                        <DkMenuItem icon="trash" danger class="images-group__remove-older" :disabled="olderUnused(row.group).length === 0 || busy" @click="removeOlderTarget = row.group">
                                            {{ $t("imageRemoveOlder") }}<template v-if="olderUnused(row.group).length > 0"> · {{ formatBytes(sum(olderUnused(row.group))) }}</template>
                                        </DkMenuItem>
                                    </DkMenu>
                                </td>
                            </tr>
                            <tr v-else :class="{ 'images-table__child': row.child }">
                                <th scope="row" class="images-table__name">
                                    <ImageName :image="row.image" :endpoint="endpoint" />
                                </th>
                                <td class="num">{{ formatBytes(row.image.sizeBytes) }}</td>
                                <td :title="row.image.createdAt ? localDateTime(row.image.createdAt) : $t('createdUnknown')">{{ row.image.createdAt ? ago(row.image.createdAt) : "—" }}</td>
                                <td v-if="scansOn"><ScanCell :state="stateOf(row.image)" :summary="scans[row.image.id]" :error="scanStatus?.errors[row.image.id]" :name="displayName(row.image)" @open="findings = row.image" /></td>
                                <td v-if="sigOn" class="images-table__sig">
                                    <router-link :to="imageLink(row.image.id, endpoint, 'origin')" class="images-table__sig-link"><SignatureBadge :signature="signatures[row.image.id]" :checking="sigQueued(row.image)" /></router-link>
                                </td>
                                <td class="images-table__update"><UpdateCell v-if="!row.image.dangling" :info="row.image.updateInfo" /><span v-else class="images-muted">–</span></td>
                                <td><ImageUsers :image="row.image" :endpoint="endpoint" /></td>
                                <td class="images-table__actions">
                                    <ImageActions
                                        :image="row.image"
                                        :endpoint="endpoint"
                                        :name="displayName(row.image)"
                                        :scans-on="scansOn"
                                        :sig-on="sigOn"
                                        :scan-queued="isQueued(row.image)"
                                        :sig-queued="sigQueued(row.image)"
                                        :pulling="pulling !== null"
                                        :busy="busy"
                                        @pull="pull($event)"
                                        @scan="scan([ row.image.id ])"
                                        @sign="checkSignatures([ row.image.id ])"
                                        @remove="removeTarget = row.image"
                                    />
                                </td>
                            </tr>
                        </template>
                    </tbody>
                </table>
            </div>

            <!-- Phones: cards -->
            <ul v-else class="image-cards">
                <template v-for="row in rows" :key="row.key">
                    <li v-if="row.kind === 'group'" class="image-card image-card--group" :class="{ 'image-card--open': isOpen(row.group) }">
                        <div class="image-card__top">
                            <button
                                type="button"
                                class="images-group__head"
                                :aria-expanded="isOpen(row.group) ? 'true' : 'false'"
                                :aria-label="$t('imageGroupToggle', [ row.group.repo ])"
                                @click="toggle(row.group)"
                            >
                                <font-awesome-icon :icon="isOpen(row.group) ? 'chevron-down' : 'chevron-right'" aria-hidden="true" />
                                <span class="images-group__repo">{{ row.group.repo }}</span>
                            </button>
                            <DkMenu v-if="$root.can('editor')" class="images-group__menu" size="sm" variant="outline-neutral" icon="ellipsis" align="end" floating :aria-label="`${$t('actions')}: ${row.group.repo}`">
                                <DkMenuItem icon="trash" danger class="images-group__remove-older" :disabled="olderUnused(row.group).length === 0 || busy" @click="removeOlderTarget = row.group">
                                    {{ $t("imageRemoveOlder") }}
                                </DkMenuItem>
                            </DkMenu>
                        </div>
                        <div class="image-card__meta">
                            <span>{{ $t("imageVersions", [ row.group.images.length ]) }}</span>
                            <span>{{ formatBytes(sum(row.group.images)) }}</span>
                            <span>{{ groupUsage(row.group) }}</span>
                        </div>
                        <div v-if="!isOpen(row.group) && newest(row.group).updateInfo" class="image-card__update">
                            <UpdateCell :info="newest(row.group).updateInfo" compact />
                        </div>
                    </li>
                    <li v-else class="image-card" :class="{ 'image-card--child': row.child }">
                        <div class="image-card__top">
                            <ImageName :image="row.image" :endpoint="endpoint" />
                            <ImageActions
                                :image="row.image"
                                :endpoint="endpoint"
                                :name="displayName(row.image)"
                                :scans-on="scansOn"
                                :sig-on="sigOn"
                                :scan-queued="isQueued(row.image)"
                                :sig-queued="sigQueued(row.image)"
                                :pulling="pulling !== null"
                                :busy="busy"
                                @pull="pull($event)"
                                @scan="scan([ row.image.id ])"
                                @sign="checkSignatures([ row.image.id ])"
                                @remove="removeTarget = row.image"
                            />
                        </div>
                        <div class="image-card__meta">
                            <span>{{ formatBytes(row.image.sizeBytes) }}</span>
                            <span>{{ row.image.createdAt ? ago(row.image.createdAt) : "—" }}</span>
                        </div>
                        <div v-if="row.image.updateInfo" class="image-card__update">
                            <UpdateCell :info="row.image.updateInfo" />
                        </div>
                        <div v-if="sigOn" class="image-card__sig">
                            <SignatureBadge :signature="signatures[row.image.id]" :checking="sigQueued(row.image)" />
                        </div>
                        <div v-if="scansOn" class="image-card__scan">
                            <ScanCell :state="stateOf(row.image)" :summary="scans[row.image.id]" :error="scanStatus?.errors[row.image.id]" :name="displayName(row.image)" compact @open="findings = row.image" />
                        </div>
                        <ImageUsers :image="row.image" :endpoint="endpoint" />
                    </li>
                </template>
            </ul>
        </section>

        <!-- Findings of a scan -->
        <ScanDialog
            v-if="findings"
            :endpoint="endpoint"
            :image-id="findings.id"
            :name="displayName(findings)"
            :rescanning="isQueued(findings)"
            @rescan="findings && scan([ findings.id ])"
            @close="findings = null"
        />

        <!-- Remove one image -->
        <DkModal
            :model-value="!!removeTarget"
            :title="$t('removeImage')"
            :ok-title="$t('removeImage')"
            ok-variant="danger"
            keep-open-on-ok
            :busy="busy"
            @update:model-value="removeTarget = $event ? removeTarget : null"
            @ok="removeImage"
        >
            <p class="mb-2"><strong class="images-mono">{{ removeTarget ? displayName(removeTarget) : "" }}</strong></p>
            <p v-if="removeTarget && removeTarget.tags.length > 1" class="mb-2">{{ $t("removeImageTags", [ removeTarget.tags.length ]) }}</p>
            <p class="mb-0">{{ $t("removeImageMsg", [ formatBytes(removeTarget?.sizeBytes ?? 0) ]) }}</p>
        </DkModal>

        <!-- Remove the older unused versions of a repository -->
        <DkModal
            :model-value="!!removeOlderTarget"
            :title="$t('imageRemoveOlder')"
            :ok-title="$t('remove')"
            ok-variant="danger"
            keep-open-on-ok
            :busy="busy"
            @update:model-value="removeOlderTarget = $event ? removeOlderTarget : null"
            @ok="removeOlder"
        >
            <template v-if="removeOlderTarget">
                <p>{{ $t("imageRemoveOlderMsg", [ olderUnused(removeOlderTarget).length, removeOlderTarget.repo, formatBytes(sum(olderUnused(removeOlderTarget))) ]) }}</p>
                <ul class="prune-list">
                    <li v-for="img in olderUnused(removeOlderTarget)" :key="img.id">
                        <span class="images-mono">{{ displayName(img) }}</span>
                        <span>{{ formatBytes(img.sizeBytes) }}</span>
                    </li>
                </ul>
            </template>
        </DkModal>

        <!-- Prune -->
        <DkModal
            :model-value="pruneAll !== null"
            :title="pruneAll ? $t('removeAllUnused') : $t('removeDangling')"
            :ok-title="$t('remove')"
            ok-variant="danger"
            keep-open-on-ok
            :busy="busy"
            @update:model-value="pruneAll = $event ? pruneAll : null"
            @ok="prune"
        >
            <p>{{ $t("pruneImagesMsg", [ pruneList.length, formatBytes(sum(pruneList)) ], pruneList.length) }}</p>
            <ul class="prune-list">
                <li v-for="img in pruneList.slice(0, 8)" :key="img.id">
                    <span class="images-mono">{{ displayName(img) }}</span>
                    <span>{{ formatBytes(img.sizeBytes) }}</span>
                </li>
                <li v-if="pruneList.length > 8" class="prune-list__more">{{ $t("andMore", [ pruneList.length - 8 ]) }}</li>
            </ul>
            <p class="form-text mb-0">{{ pruneAll ? $t("pruneAllHint") : $t("pruneDanglingHint") }}</p>
        </DkModal>
    </div>
</template>

<script setup lang="ts">
/**
 * The images of a host: size, age, which stacks use them and whether a
 * newer one is out. Versions of one repository are grouped. Each row has
 * the same actions: Update when there is one, the rest in its ⋯ menu.
 */
import { handleBlocked } from "../components/enforcement/enforcement";
import { computed, getCurrentInstance, onBeforeUnmount, ref, watch } from "vue";
import { useRoute } from "vue-router";
import { useI18n } from "vue-i18n";
import DkButton from "../components/ui/DkButton.vue";
import DkMenu from "../components/ui/DkMenu.vue";
import DkMenuItem from "../components/ui/DkMenuItem.vue";
import DkModal from "../components/ui/DkModal.vue";
import HostPicker, { hostFromRoute } from "../components/HostPicker.vue";
import FilterTiles, { type FilterTile } from "../components/FilterTiles.vue";
import ImageName from "../components/images/ImageName.vue";
import ImageUsers from "../components/images/ImageUsers.vue";
import ScanCell from "../components/scans/ScanCell.vue";
import SignatureBadge from "../components/signatures/SignatureBadge.vue";
import type { ImageSignature, SignatureCheckStatus } from "../components/signatures/signatures";
import ScanDialog from "../components/scans/ScanDialog.vue";
import { scanState, severityWeight } from "../components/scans/scans";
import type { ScanStatus, ScanSummary } from "../components/scans/scans";
import { displayName, imageLink } from "../components/images/images";
import type { ImageInfo } from "../components/images/images";
import UpdateCell from "../components/images/UpdateCell.vue";
import ImageActions from "../components/images/ImageActions.vue";
import { formatBytes, localDateTime, shortDuration } from "../components/stack/stackDetails";

type Filter = "all" | "used" | "unused" | "dangling" | "update";
type SortKey = "name" | "size" | "created" | "vulns";

const { t } = useI18n();
const route = useRoute();
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const root = getCurrentInstance()?.proxy?.$root as any;

const endpoint = computed(() => hostFromRoute(route.query.host));

// Data
const images = ref<ImageInfo[]>([]);
const checkedAt = ref<string | null>(null);
const loading = ref(false);
const error = ref("");
const busy = ref(false);
const checking = ref(false);
// Vulnerability scans: latest result per image ID, and the queue
const scans = ref<Record<string, ScanSummary>>({});
const scanStatus = ref<ScanStatus | null>(null);
const scanStarting = ref<"all" | string | null>(null);
/** Image whose findings are open */
const findings = ref<ImageInfo | null>(null);
let timer: ReturnType<typeof setTimeout> | undefined;

interface ListAnswer {
    ok: boolean;
    msg?: string;
    images?: ImageInfo[];
    checkedAt?: string | null;
    scans?: Record<string, ScanSummary>;
    scanStatus?: ScanStatus | null;
    signatures?: Record<string, ImageSignature>;
    signatureStatus?: SignatureCheckStatus | null;
}

/** Load the list, and again every minute, every few seconds while scans run */
function load() {
    clearTimeout(timer);
    loading.value = true;
    const key = endpoint.value;
    root.emitAgent(key, "imageList", (res: ListAnswer) => {
        if (key !== endpoint.value) {
            return;
        }
        loading.value = false;
        if (res.ok) {
            images.value = res.images ?? [];
            checkedAt.value = res.checkedAt ?? null;
            scans.value = res.scans ?? {};
            scanStatus.value = res.scanStatus ?? null;
            signatures.value = res.signatures ?? {};
            signatureStatus.value = res.signatureStatus ?? null;
            error.value = "";
        } else {
            error.value = res.msg ?? t("loadFailed");
        }
        timer = setTimeout(load, scansBusy.value || sigBusy.value ? 3000 : 60 * 1000);
    });
}

// Signature checks: latest result per image ID, and the queue
const signatures = ref<Record<string, ImageSignature>>({});
const signatureStatus = ref<SignatureCheckStatus | null>(null);
const sigStarting = ref(false);
const sigOn = computed(() => signatureStatus.value?.settings.enabled === true);
const sigRemaining = computed(() => (signatureStatus.value?.queued.length ?? 0) + (signatureStatus.value?.checking ? 1 : 0));
const sigBusy = computed(() => sigRemaining.value > 0);
const sigQueued = (image: ImageInfo) => signatureStatus.value?.checking === image.id || !!signatureStatus.value?.queued.includes(image.id);

/**
 * Queue images for a signature check
 * @param ids Image IDs, or "all"
 */
function checkSignatures(ids: string[] | "all") {
    sigStarting.value = true;
    root.emitAgent(endpoint.value, "checkSignatures", ids, (res: { ok: boolean; msg?: string; msgi18n?: boolean; queued?: number; status?: SignatureCheckStatus }) => {
        sigStarting.value = false;
        if (res.ok && res.status) {
            signatureStatus.value = res.status;
            clearTimeout(timer);
            timer = setTimeout(load, 1500);
        } else {
            root.toastRes(res);
        }
    });
}

/**
 * The table never gets narrower than its fixed columns plus room for the
 * name; below that it scrolls in its panel (widths as in the style below)
 */
const NAME_MIN_REM = 18;
const tableMinRem = computed(() => NAME_MIN_REM + 6.5 + 8 + 8.5 + 10 + 11 + (scansOn.value ? 9.5 : 0) + (sigOn.value ? 8 : 0));

const scansOn = computed(() => scanStatus.value?.settings.enabled === true);
const scanRemaining = computed(() => (scanStatus.value?.queued.length ?? 0) + (scanStatus.value?.scanning ? 1 : 0));
const scansBusy = computed(() => scanRemaining.value > 0);
const stateOf = (image: ImageInfo) => scanState(image.id, scanStatus.value, scans.value[image.id]);
const isQueued = (image: ImageInfo) => [ "queued", "scanning" ].includes(stateOf(image));

/**
 * Queue images for a scan
 * @param ids Image IDs, or "all"
 */
function scan(ids: string[] | "all") {
    scanStarting.value = ids === "all" ? "all" : ids[0];
    root.emitAgent(endpoint.value, "scanImages", ids, (res: { ok: boolean; msg?: string; msgi18n?: boolean; queued?: number; status?: ScanStatus }) => {
        scanStarting.value = null;
        if (res.ok && res.status) {
            scanStatus.value = res.status;
            if (ids === "all") {
                root.toastSuccess(t("scanQueuedCount", [ res.queued ?? 0 ], res.queued ?? 0));
            }
            clearTimeout(timer);
            timer = setTimeout(load, 3000);
        } else {
            root.toastRes(res);
        }
    });
}

watch(endpoint, () => {
    images.value = [];
    scans.value = {};
    scanStatus.value = null;
    signatures.value = {};
    signatureStatus.value = null;
    findings.value = null;
    error.value = "";
    load();
}, { immediate: true });
onBeforeUnmount(() => clearTimeout(timer));

/** Ask the registries now, then show the new update state */
function checkUpdates() {
    checking.value = true;
    root.emitAgent(endpoint.value, "checkImageUpdates", (res: { ok: boolean; msg?: string }) => {
        checking.value = false;
        if (!res.ok) {
            root.toastRes(res);
        }
        load();
    });
}

/** The image being pulled */
const pulling = ref<string | null>(null);

/**
 * Pull an image (a new image for its tag, or a newer version), then reload
 * @param ref repo:tag
 */
function pull(ref: string, force = false) {
    pulling.value = ref;
    root.toastSuccess(t("updPulling", [ ref ]));
    root.emitAgent(endpoint.value, "pullImage", ref, { force }, (res: { ok: boolean; msg?: string; msgi18n?: boolean }) => {
        pulling.value = null;
        // Enforcement kept the old image: the dialog offers to use the new one anyway
        if (handleBlocked(res, "pull", () => pull(ref, true))) {
            load();
            return;
        }
        root.toastRes(res.ok ? { ...res,
            msg: t("imagePulled", [ ref ]),
            msgi18n: false } : res);
        load();
    });
}

// Filters
const filter = ref<Filter>("all");
const search = ref("");
const sortKey = ref<SortKey>("created");
const sortDesc = ref(true);

const sum = (list: ImageInfo[]) => list.reduce((total, image) => total + image.sizeBytes, 0);
const usedImages = computed(() => images.value.filter(image => image.users.length > 0));
const unusedImages = computed(() => images.value.filter(image => image.users.length === 0));
const danglingImages = computed(() => unusedImages.value.filter(image => image.dangling));
const updateImages = computed(() => images.value.filter(image => image.update));

const tiles = computed<FilterTile[]>(() => [
    {
        key: "all" as Filter,
        label: t("allImages"),
        count: images.value.length,
        sub: formatBytes(sum(images.value)),
        tone: "",
    },
    {
        key: "used" as Filter,
        label: t("inUse"),
        count: usedImages.value.length,
        sub: formatBytes(sum(usedImages.value)),
        tone: "",
    },
    {
        key: "unused" as Filter,
        label: t("unused"),
        count: unusedImages.value.length,
        sub: formatBytes(sum(unusedImages.value)),
        tone: unusedImages.value.length > 0 ? "warning" : "",
    },
    {
        key: "dangling" as Filter,
        label: t("dangling"),
        count: danglingImages.value.length,
        sub: formatBytes(sum(danglingImages.value)),
        tone: "",
    },
    {
        key: "update" as Filter,
        label: t("updatesAvailable"),
        count: updateImages.value.length,
        sub: t("stackCount", [ stacksWithUpdates.value ], stacksWithUpdates.value),
        tone: updateImages.value.length > 0 ? "accent" : "",
    },
]);

const stacksWithUpdates = computed(() => new Set(updateImages.value.flatMap(image => image.users.map(user => user.project).filter(Boolean))).size);

const shown = computed(() => {
    const query = search.value.trim().toLowerCase();
    const list = images.value.filter((image) => {
        if (filter.value === "used" && image.users.length === 0) {
            return false;
        }
        if (filter.value === "unused" && image.users.length > 0) {
            return false;
        }
        if (filter.value === "dangling" && !(image.dangling && image.users.length === 0)) {
            return false;
        }
        if (filter.value === "update" && !image.update) {
            return false;
        }
        if (query) {
            const text = [ image.id, ...image.tags, ...image.users.map(user => `${user.project} ${user.container}`) ].join(" ").toLowerCase();
            return text.includes(query);
        }
        return true;
    });
    return list;
});

/** The versions of one repository; an untagged image is a group of its own */
interface Group {
    key: string;
    repo: string;
    /** Newest first */
    images: ImageInfo[];
}

type Row = { kind: "group"; key: string; group: Group } | { kind: "image"; key: string; image: ImageInfo; child: boolean };

const repoOf = (image: ImageInfo) => image.tags[0] ? image.tags[0].slice(0, image.tags[0].lastIndexOf(":")) : "";
const newest = (group: Group) => group.images[0];

const groups = computed<Group[]>(() => {
    const byRepo = new Map<string, Group>();
    for (const image of shown.value) {
        const repo = repoOf(image);
        const key = repo ? `repo:${repo}` : `id:${image.id}`;
        let group = byRepo.get(key);
        if (!group) {
            group = { key,
                repo,
                images: [] };
            byRepo.set(key, group);
        }
        group.images.push(image);
    }
    const list = [ ...byRepo.values() ];
    for (const group of list) {
        group.images.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }
    const direction = sortDesc.value ? -1 : 1;
    const worst = (group: Group) => Math.max(...group.images.map(image => severityWeight(scans.value[image.id]?.counts)));
    return list.sort((a, b) => {
        if (sortKey.value === "size") {
            return (sum(a.images) - sum(b.images)) * direction;
        }
        if (sortKey.value === "vulns") {
            return (worst(a) - worst(b)) * direction;
        }
        if (sortKey.value === "created") {
            return newest(a).createdAt.localeCompare(newest(b).createdAt) * direction;
        }
        // Untagged ones last
        return (a.repo ? 0 : 1) - (b.repo ? 0 : 1) || displayName(newest(a)).localeCompare(displayName(newest(b)));
    });
});

/** Groups the user opened or closed */
const toggled = ref<Record<string, boolean>>({});

/**
 * Whether a group shows its versions: when the user said so; else while
 * searching, or when a version needs attention (an update, a critical
 * vulnerability)
 * @param group Group
 * @returns Open
 */
function isOpen(group: Group): boolean {
    const own = toggled.value[group.key];
    if (own !== undefined) {
        return own;
    }
    return search.value.trim() !== "" || group.images.some(image => image.update || (scans.value[image.id]?.counts.critical ?? 0) > 0);
}

// A new search opens the groups it finds again
watch(search, () => {
    toggled.value = {};
});

/**
 * Open or close a group
 * @param group Group
 */
function toggle(group: Group) {
    toggled.value = { ...toggled.value,
        [group.key]: !isOpen(group) };
}

const rows = computed<Row[]>(() => groups.value.flatMap((group): Row[] => {
    if (group.images.length === 1) {
        return [{ kind: "image",
            key: group.images[0].id,
            image: group.images[0],
            child: false }];
    }
    return [
        { kind: "group",
            key: group.key,
            group },
        ...(isOpen(group) ? group.images.map(image => ({ kind: "image" as const,
            key: image.id,
            image,
            child: true })) : []),
    ];
}));

/**
 * The tags of a group's versions, newest first
 * @param group Group
 * @returns Tags
 */
const groupTags = (group: Group) => group.images.flatMap(image => image.tags
    .filter(tag => tag.slice(0, tag.lastIndexOf(":")) === group.repo)
    .map(tag => tag.slice(tag.lastIndexOf(":") + 1)));

/**
 * How many versions are in use
 * @param group Group
 * @returns e.g. "1 of 3 in use"
 */
function groupUsage(group: Group): string {
    const used = group.images.filter(image => image.users.length > 0).length;
    return used === 0 ? t("imageGroupUnused") : t("imageGroupUsed", [ used, group.images.length ]);
}

/**
 * The versions that can go: older than the newest, and unused
 * @param group Group
 * @returns Images
 */
const olderUnused = (group: Group) => group.images.slice(1).filter(image => image.users.length === 0);

/**
 * Sort by a column; again to turn the order around
 * @param key Column
 */
function sortBy(key: SortKey) {
    if (sortKey.value === key) {
        sortDesc.value = !sortDesc.value;
    } else {
        sortKey.value = key;
        sortDesc.value = key !== "name";
    }
}

const ariaSort = (key: SortKey) => sortKey.value !== key ? "none" : key === "name" ? "ascending" : sortDesc.value ? "descending" : "ascending";
const sortIcon = (key: SortKey) => sortKey.value !== key ? "sort" : key === "name" || !sortDesc.value ? "sort-up" : "sort-down";

/**
 * How long ago
 * @param iso ISO time
 * @returns e.g. "3 d ago"
 */
function ago(iso: string) {
    const ms = Date.now() - Date.parse(iso);
    if (ms < 60 * 1000) {
        return t("justNow");
    }
    const days = Math.floor(ms / 86400000);
    let text = shortDuration(ms);
    if (days >= 365) {
        text = t("unitYears", [ Math.floor(days / 365) ]);
    } else if (days >= 60) {
        text = t("unitMonths", [ Math.floor(days / 30) ]);
    } else if (days >= 1) {
        text = t("unitDays", [ days ]);
    }
    return t("timeAgo", [ text ]);
}

// Remove one
const removeTarget = ref<ImageInfo | null>(null);

/**
 * Remove an image: each of its tags, or by ID when it has none
 * @param image Image
 * @returns The last answer
 */
async function removeOne(image: ImageInfo): Promise<{ ok: boolean; msg?: string }> {
    const refs = image.tags.length > 0 ? image.tags : [ image.id ];
    let last: { ok: boolean; msg?: string } = { ok: true };
    for (const ref of refs) {
        last = await new Promise(resolve => root.emitAgent(endpoint.value, "removeImage", ref, resolve));
        if (!last.ok) {
            break;
        }
    }
    return last;
}

/**
 * Remove the image of the confirm dialog
 * @returns Promise
 */
async function removeImage() {
    const image = removeTarget.value;
    if (!image) {
        return;
    }
    busy.value = true;
    const last = await removeOne(image);
    busy.value = false;
    if (last.ok) {
        root.toastSuccess(t("imageRemovedFreed", [ displayName(image), formatBytes(image.sizeBytes) ]));
        removeTarget.value = null;
    } else {
        root.toastRes(last);
    }
    load();
}

// Remove the older unused versions of a repository
const removeOlderTarget = ref<Group | null>(null);

/**
 * Remove them one by one; stop at the first error
 * @returns Promise
 */
async function removeOlder() {
    const group = removeOlderTarget.value;
    if (!group) {
        return;
    }
    busy.value = true;
    let removed = 0;
    let freed = 0;
    let last: { ok: boolean; msg?: string } = { ok: true };
    for (const image of olderUnused(group)) {
        last = await removeOne(image);
        if (!last.ok) {
            break;
        }
        removed++;
        freed += image.sizeBytes;
    }
    busy.value = false;
    if (last.ok) {
        root.toastSuccess(t("imageRemovedOlder", [ removed, formatBytes(freed) ]));
        removeOlderTarget.value = null;
    } else {
        root.toastRes(last);
    }
    load();
}

// Prune
const pruneAll = ref<boolean | null>(null);
const pruneList = computed(() => (pruneAll.value ? unusedImages.value : danglingImages.value));

/**
 * Open the prune confirm
 * @param all All unused, or only dangling
 */
function askPrune(all: boolean) {
    pruneAll.value = all;
}

/** Prune and tell how much space it freed */
function prune() {
    busy.value = true;
    root.emitAgent(endpoint.value, "pruneImages", pruneAll.value === true, (res: { ok: boolean; msg?: string; freedBytes?: number }) => {
        busy.value = false;
        if (res.ok) {
            root.toastSuccess(t("imagesPruned", [ formatBytes(res.freedBytes ?? 0) ]));
            pruneAll.value = null;
        } else {
            root.toastRes(res);
        }
        load();
    });
}
</script>

<style scoped lang="scss">

.images-page__head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--dk-space-3) var(--dk-space-4);
    margin-bottom: var(--dk-space-4);
}

.images-page__title {
    margin: 0;
    font-size: var(--dk-font-size-xl, 1.5rem);
}

.images-toolbar {
    flex-wrap: wrap;

    @media (max-width: 575.98px) {
        .images-toolbar__search {
            flex: 1 1 100%;
        }

        .images-toolbar__checked {
            margin-left: 0;
        }

        :deep(.dk-menu) {
            margin-left: auto;
        }
    }
}

.images-toolbar__search {
    position: relative;
    flex: 0 1 280px;

    input {
        padding-left: 28px;
    }
}

.images-toolbar__search-icon {
    position: absolute;
    top: 50%;
    left: 10px;
    transform: translateY(-50%);
    color: var(--dk-color-placeholder);
    font-size: var(--dk-font-size-xs);
}

.images-toolbar__checked {
    margin-left: auto;
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-xs);
}

.images-toolbar__link {
    margin-left: var(--dk-space-2);
    padding: 0;
    border: 0;
    background: none;
    color: var(--dk-color-accent-text);

    &:hover {
        text-decoration: underline;
    }
}

.images-table-wrap {
    // The containing block of the visually hidden header text too, or it
    // widens the page from where the table ends
    position: relative;
    overflow-x: auto;
}

.images-table {
    width: 100%;
    table-layout: fixed;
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

    td {
        overflow: hidden;
        text-overflow: ellipsis;
    }
}

.images-table__sort {
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;

    svg {
        margin-left: 2px;
        opacity: 0.6;
    }
}

.images-table__name {
    font-weight: normal;
    overflow-wrap: anywhere;
}

// Fixed widths: opening a group doesn't move the columns
.images-col--name { width: auto; }
.images-col--size { width: 6.5rem; }
.images-col--created { width: 8rem; }
.images-col--vulns { width: 9.5rem; }
.images-col--sig { width: 8rem; }
.images-col--update { width: 8.5rem; }
.images-col--users { width: 10rem; }
.images-col--actions { width: 11rem; }

.images-table td.images-table__actions {
    text-align: right;
    white-space: nowrap;
}

.images-group {
    background: var(--dk-color-surface-header, transparent);
}

.images-group__name {
    display: flex;
    align-items: flex-start;
    gap: var(--dk-space-2);
}

.images-group__toggle,
.images-group__head {
    display: inline-flex;
    align-items: center;
    gap: var(--dk-space-2);
    padding: 2px 4px;
    border: 0;
    background: none;
    color: var(--dk-color-text-muted);
    font: inherit;
    text-align: left;

    &:hover {
        color: var(--dk-color-text-strong);
    }

    &:focus:not(:focus-visible) {
        outline: none;
    }
}

.images-group__toggle svg {
    width: 0.75rem;
}

.images-group__line {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--dk-space-1) var(--dk-space-2);
}

.images-group__repo {
    user-select: none;
    padding: 0;
    border: 0;
    background: none;
    color: var(--dk-color-text-strong);
    font: inherit;
    font-weight: 600;
    text-align: left;
    word-break: break-all;
}

.images-group__count {
    padding: 0 6px;
    border-radius: var(--dk-radius-pill);
    background: var(--dk-color-hover);
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-xs);
    font-weight: 500;
    white-space: nowrap;
}

.images-group__tags {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    margin-top: 2px;
}

.images-group__tag {
    padding: 0 6px;
    border: 1px solid var(--dk-color-border);
    border-radius: var(--dk-radius-xs);
    font-family: var(--dk-font-mono);
    font-size: var(--dk-font-size-xs);
}

.images-group__users {
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-xs);
}

.images-table__child > th:first-child {
    padding-left: calc(var(--dk-space-4) + 1.75rem);
    box-shadow: inset 2px 0 0 var(--dk-color-border);
}

.images-table__update {
    min-width: 7rem;
}

.images-muted {
    color: var(--dk-color-text-muted);
}

.images-mono {
    font-family: var(--dk-font-mono);
}

.image-cards {
    margin: 0;
    padding: var(--dk-space-3);
    list-style: none;
}

.image-card {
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

.image-card--group {
    background: var(--dk-color-surface-header, transparent);
}

.image-card--child {
    margin-left: var(--dk-space-3);
    border-left-width: 2px;
}

.image-card__top {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--dk-space-3);
}

.image-card__meta {
    display: flex;
    gap: var(--dk-space-4);
    color: var(--dk-color-text-muted);
    font-size: var(--dk-font-size-xs);
}

.images-table__sig-link {
    text-decoration: none;

    &:hover {
        text-decoration: underline;
    }
}

.image-card__sig {
    font-size: var(--dk-font-size-xs);
}

.image-card__update {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--dk-space-2);
}

.image-card__scan {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--dk-space-2) var(--dk-space-3);
}

.prune-list {
    margin: 0 0 var(--dk-space-3);
    padding: 0;
    list-style: none;
    font-size: var(--dk-font-size-sm);

    li {
        display: flex;
        justify-content: space-between;
        gap: var(--dk-space-3);
        padding: 2px 0;
    }
}

.prune-list__more {
    color: var(--dk-color-text-muted);
}
</style>
